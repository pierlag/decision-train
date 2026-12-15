# Architecture

English · [Français](ARCHITECTURE.fr.md)

In one sentence: **the simulation runs in the browser; the local Node server only keeps the Azure credentials on the server side and relays typed questions to Microsoft-Decision-1.1.**

## Overview

```text
 BROWSER (React + SVG)                                     LOCAL NODE SERVER               AZURE
 ---------------------                                     (127.0.0.1:4747)                -----
 Runner ---- fixed 0.1 s step ---> Sim (deterministic engine)
   |                                 |  opens decisions
   |                                 v
   |                            Orchestrator --- POST /api/decision/evaluate ---> app.ts
   |                                 ^   buildRequest / interpret                    | guards, validateRequest
   |                                 |                                               v
   |                                 +---- typed answers <--- azure.ts ---- POST {resource}/providers/microsoft/v1/systemone
   |                                                          auth.ts (key or Entra token)     (Microsoft-Decision-1.1)
   +--> Store (snapshot every 250 ms) --> SVG diorama + six panels
```

Without Azure (or during an outage), the engine settles its decisions itself with the local controller, and the interface says so.

## Three layers

| Folder | Role | Depends on |
|---|---|---|
| `src/shared` | Code shared by client and server, without React or Node: decision contract, network, simulation engine, language catalogue (`i18n/`) | nothing |
| `src/server` | Local HTTP server: configuration, authentication, Azure client, guards, static files | `shared` |
| `src/client` | Interface: simulation loop, orchestrator, SVG map, panels | `shared` |

The typed contract (`shared/decision/contract.ts`) is the seam: the client builds the questions, the server validates them again (`validateRequest`) and normalises Azure's answers (`normalizeResponse`), and the client reads them once more.

## Languages (`src/shared/i18n`, `src/client/i18n.ts`)

French and English share one catalogue and one rendering path, in all three layers.

- **One catalogue.** `src/shared/i18n/messages/` (`sim`, `model`, `server`, `ui`, `panels`, `desk`) holds one entry per key with a French and an English text, with identical `{name}` markers and, when needed, plural variants chosen by the language's `Intl.PluralRules`. The parameters of a key are checked at compile time (`ParamNames`). A test checks that every key has both texts, the same markers and the same plural variants.
- **Three kinds of text.** Plain strings, which are never translated (train names `O-Flocon`, `E-Comète`, `F-Hotte-1`, `R-Lutin`…, identifiers); `LText { fr, en }` for static bilingual data such as place names; and `Msg { k, p }`, a structured message that is serialisable to JSON, whose parameters may themselves be numbers, bilingual texts or nested messages. `tx(lang, value)` renders any of them, `t(lang, key, params)` renders a catalogue key.
- **The simulation stores messages, not sentences.** The journal, the decision summaries, the notifications and the history keep `Msg` values and are rendered when they are displayed, so they follow a language switch retroactively. The engine behaves identically in both languages (a test compares the state of two simulations after building a request in each language).
- **Client** (`src/client/i18n.ts`). `langStore` resolves the language in this order: `?lang=` in the address, the choice remembered in `localStorage` (key `reseau-de-noel.lang`), `navigator.languages`, then French. `setLang` remembers the choice, keeps an existing `?lang=` in sync (otherwise a reload would undo the choice) and updates `<html lang>`, the tab title and the meta description. `useI18n()` re-renders a component when the language changes; `current()` serves code outside React (notifications, error messages). `ui/LangSwitch.tsx` is the selector, in the top bar and on the gift screen.
- **Requests to the model.** `buildRequest`, `comparisonInput`, `verdictRequest` and `intentRequest` take a `lang` and write the scenario sentence, the place names, the `instructions`, the `criteria` and the score levels in that language; the built request carries its `lang`, and each recorded exchange keeps it. A custom instruction is sent as typed (`translatePolicy` only translates presets). The connection probe (`probeRequest`) is a fixed technical request in English, independent of the interface language. See [MODEL.md](MODEL.md#language-of-the-requests).
- **Server.** The client sends `X-Lang` with every call. `requestLang` (in `app.ts`) takes `X-Lang`, then `Accept-Language`, then French, and only decides the language of the messages returned to the browser (errors, status texts, configuration problems, which are structured messages rendered per request). The console lines (banner, start-up errors) use `APP_LANG`, then the system `LANG`, then French. Internal invariant errors meant for developers keep their French text, and so does the plain `message` of a `MsgError` (used by traces and tests): the interface renders the structured `msg` of a `MsgError` in the current language.

## The simulation engine (`src/shared/sim`)

- **Deterministic.** Seeded pseudo-random generator (`rng.ts`), fixed step `DT = 0.1 s` (`kinematics.ts`), shared immutable network. Time is in simulated seconds; the ×1 to ×8 speeds only change the number of steps per frame (48 at most).
- **Movement.** Each train follows a "tape" of track elements (`tape.ts`) and cannot go beyond its movement-authority limit; braking is planned at 85% of the nominal deceleration (`BRAKE_FACTOR`). The cars follow the head (`CAR_GAP`).
- **Reservations.** `arbitrate.ts` runs every 0.3 s: section requests (edges and switches, shared resource keys) without conflict are granted in order of arrival. When several trains claim the same resources, **a priority decision is opened**: that is the `choice` question put to the model.
- **Stops and connections.** `dwell.ts` and `stations.ts` handle the platform stop, passenger boarding, connections and the "hold or not" question. The timetable allows 8% + 7 s per run (`sched` in `trains.ts`).
- **Disturbances.** `incidents.ts` (snow, blocked track, crossing failure, train breakdown, crowds) and `crossings.ts` (barriers, a failed crossing that can be crossed at reduced speed).
- **Instructions, desk and review.** `policy.ts` (the example instructions and the catch-up target), `questions.ts` (building the requests), `comparison.ts` (the A/B trials and the verdict of Step by step mode) and `human.ts` (the central-desk recovery: sentences, literal reader, projection of the contact).
- **Safety.** `safety.ts`: validator independent of the decision controller (see below).
- **Snapshot.** `snapshot.ts` produces the `PanelSnapshot` read by the panels; `clock.ts` formats the time (the day starts at 17:00).

## Life cycle of a decision

1. **Opening** (`decisions.ts`, `create`): identifier `d0001…`, local-controller answer always computed (`localAnswer`, `localWhy`) and deadline `deadline = t + max(12, 6 × speed)` simulated seconds.
2. **`local` mode** (local controller chosen, Azure not configured, server unreachable or circuit breaker open): the decision is settled immediately with `localAnswer`, source `local`.
3. **`external` mode** (Azure chosen, configured, circuit breaker closed): the decision stays open, the train concerned waits ("decision"). The orchestrator (200 ms loop, one call at a time, at least 700 ms between two sends) calls `buildRequest`: at most six decisions, plus the pressure question every 15 s, with a bounded summary state (12,288 bytes at most).
4. **Call**: `POST /api/decision/evaluate` → server guards → Azure.
5. **Reading** (`interpret`): each typed answer is handed to `applyDecision`, which applies the guards specific to the decision (allowlist, fairness, feasibility, staleness). A rejected answer is replaced by a safe local choice (the local controller's answer or the best feasible candidate) and marked as rejected.
6. **Deadline** (`expireDecisions`): with no answer in time, the local answer applies, source `timeout`.
7. **Late or stale answers**: an answer that arrives after the decision was settled is displayed "Too late" with no effect; one from an earlier generation (after *Restart*) or arriving more than 1.5 times the deadline later is ignored.
8. **Trace**: each decision leaves a `DecisionRecord` (source, applied answer, proposed answer, rejected answer, reason, summary written by the application) and feeds the per-source indicators.

Azure outage: on error, the open decisions pass straight to the local controller (`resolveOpenLocally`). After three consecutive failures or a fatal error (unauthorised, forbidden, not found, not configured, invalid request), a **circuit breaker** keeps the local controller in command for 20 s (60 s if fatal), then the application retries **the same deployment**: it never switches to another model.

## The server (`src/server`)

| File | Role |
|---|---|
| `index.ts` | Entry point: loads the configuration, listens on the loopback interface, prints the address and the provider (in the console language, see above) |
| `config.ts` | Reads and validates the environment (`.env` via `process.loadEnvFile`); non-secret problems are exposed to the interface as structured messages |
| `auth.ts` | API key or Entra tokens (`DefaultAzureCredential` / `AzureCliCredential`), cache with a 5-minute margin, `redact()` |
| `azure.ts` | `AzureDecisionClient`: single call to `/providers/microsoft/v1/systemone`, timeouts, bounded retries, response normalisation |
| `app.ts` | Routes `GET /api/health`, `GET /api/status`, `POST /api/decision/evaluate`, `POST /api/decision/probe`, guards, `requestLang` and static files |

The detail of the protections is in [SECURITY.md](SECURITY.md).

## The client (`src/client`)

| Element | Role |
|---|---|
| `runner.ts` | `requestAnimationFrame` loop, fixed step, interpolation of the poses between the last two steps, panel snapshot every 250 ms |
| `orchestrator.ts` | Provider preference (remembered in `localStorage`), sends, circuit breaker, exchange log (40 at most), language-aware instructions and exchanges |
| `stepReview.ts` | Step by step mode: the A/B trials, the verdict and the confirmation, in the chosen language |
| `api.ts`, `store.ts`, `app.ts` | Calls to `/api` (with `X-Decision-Rail` and `X-Lang`), small observable store (`useSyncExternalStore`), shared instances |
| `i18n.ts` | Language store, resolution, `useI18n()` (see [Languages](#languages-srcsharedi18n-srcclienti18nts)) |
| `map/` | SVG diorama: static scenery, trains, barriers, road cars, snow; gestures and camera (`controller.ts`) |
| `ui/` | Shell, top bar, language selector, tabs, provider badge, charts, the gift screen, the human desk, the panels (`ui/panels/`) |

Two particularities to know: the diorama builds its DOM imperatively (do not wrap it in `React.StrictMode`), and the simulation is driven by `requestAnimationFrame`, which the browser slows down in a hidden tab.

## Build and tests

- `npm run build:client`: Vite → `dist/client` (fingerprinted assets; fonts emitted as files to stay under `font-src 'self'`).
- `npm run build:server`: esbuild (`scripts/build-server.mjs`) → `dist/server/index.mjs`. The dependencies (including `@azure/identity`) stay in `node_modules`: `npm install` is required before `npm start`.
- `tests/` (Vitest, 100 tests in 11 files): `network.test.ts` (graph and routing), `engine.test.ts` (simulation, safety, incidents, external decisions), `decision.test.ts` (contract, Azure transport against the fake endpoint, configuration), `server.test.ts` (local server unconfigured, hosted mode, local server with a fake Azure), `human.test.ts` (central desk), `policy.test.ts` (example instructions and catch-up target), `itinerary.test.ts` (timetable map), `traffic.test.ts` (road traffic), `i18n.test.ts` (catalogue parity, language resolution, network texts, requests to Decision in both languages), `client/i18n.test.ts` (detection and French fallback, remembered choice, `?lang=` priority, document attributes, subscriptions), `client/stepReview.test.ts` (Step by step confirmation, in both languages) and `fakeAzure.ts`, a fake Azure endpoint **reserved for tests**.
- `scripts/smoke.mjs`: end-to-end browser run, without a real or configured Azure; it includes the English checks (language detection, switch, persistence) and the phone layout.
- `scripts/e2e-azure.mjs` (`npm run e2e:azure`): starts `FakeAzure` and an instance of the application server on random ports, then drives the real client in Edge: valid answers, 503 outages and resumption, manual switch ("Late" answer), a request that is too slow ("No answer in time"), zero safety violations, no leak of the key. It is the only automatic verification of `orchestrator.ts`, which has no unit test.
- `scripts/e2e-policy.mjs` (`npm run e2e:policy`) and `scripts/e2e-human.mjs` (`npm run e2e:human`): the two instructions on the same paused network, and the human desk. All the browser scripts pin the French locale (Playwright's default `en-US` would switch the interface to English), except the English block of the smoke test.
