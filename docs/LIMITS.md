# Limits and points to confirm

English · [Français](LIMITS.fr.md)

This document separates what has been **verified** from what remains **simplified, assumed or not measured**. Read it before drawing any conclusion about Microsoft-Decision-1.1 from this demo.

## 1. Scope of the Azure trials

- The connection (`POST {endpoint}/providers/microsoft/v1/systemone`, key or Microsoft Entra ID, typed questions) is written from the [official documentation](https://learn.microsoft.com/en-us/azure/foundry/foundry-models/how-to/use-foundry-models-microsoft-decision).
- The server probe and the five desk sentences got answers on a real deployment with Entra CLI authentication. The same five sentences, and the F1 / F2 priority conflict with opposite instructions, were also tried in English (see [MODEL.md](MODEL.md#language-of-the-requests)): small samples, not a benchmark. The failure, delay and invalid-response tests use a **fake Azure** (`tests/fakeAzure.ts`), not disturbances of the real service.
- Reading the answers is **strict**: an out-of-contract answer (a different probability scale, an unknown option, a missing field) is refused as a whole (`invalid_response`, shown as "Invalid Azure response") and the fallback controller takes over, visibly. The application does not silently correct anything. If the real scale differs from the 0–1 assumption, the demo will therefore stay on the fallback until the reader is adjusted.
- API-key authentication in production, minimal roles, quotas and latency under load are not characterised. The timeouts and caps in the code are not service guarantees.

## 2. What the model decides, and what it does not

- It settles four questions asked by the application: **priority** between trains in conflict (choice), **holding** a train for a connection (true or false), **putting the spare train into service** (true or false), network **pressure** (low, medium, high, asked every 15 s).
- It drives nothing. The deterministic engine reserves tracks, sets switches, commands barriers and brakes; the safety validator watches the simulation without consulting the decision controller.
- A valid answer can still be set aside by the guards: choice outside the list, fairness (a train that has been waiting for more than 45 s goes first), section no longer feasible, connection window exceeded, spare train already gone. Each rejection is logged and flagged.
- **No explanation from the model.** The decision summaries are written by the application. The probabilities and the confidence returned are displayed in Technical but are not used to rank the options: only the choice, `noul ≥ 0.5` and the mean score (pressure) are used.
- **Nothing shows that Azure decides better** than the local controller. It would take a comparison of the two modes on the same seeds and incidents, with punctuality and waiting measurements.
- At the human desk, the model **interprets** a fifth question, without commanding the trains. The reservation is checked by the engine and then confirmed by the operator. The explanations come from the simulator, never from a private reasoning of the model.
- A projected contact is an overlap in the superposition of two local branches, sampled every 0.5 s for at most 30 s. The absence of an observed contact in that window does not make a double reservation admissible. The general stop is instantaneous in this game, not an emergency braking-distance model.

## 3. When Azure is slow

- An open decision keeps Azure as its source until its deadline: `max(12, 6 × speed)` simulated seconds, that is about **12 real seconds at ×1 and 6 real seconds at ×2, ×4 and ×8**. After that, the fallback decides (marked "Timeout").
- An answer that arrives afterwards is not applied: it is counted "Late" (already settled by the fallback) or "Stale" (state changed too much, beyond 1.5 times the deadline).
- The network timeouts are longer than this deadline: 8 s per request on the browser side, 9 s per attempt and 15 s in total on the server side. A slow answer can therefore arrive and no longer be of any use.
- At most one request at a time, spaced by 0.7 s, with up to 6 decisions grouped. After 3 failures in a row, or an authentication, authorisation, deployment, configuration or request error, the circuit breaker leaves the fallback in command for 20 s (repeated failures) or 60 s (fatal error), then retries **the same deployment**, never another model.
- At high speed, a latency of a few seconds is therefore enough to make part of the decisions switch. The "Azure", "Fallback", "Timeout" chips and the counters of the Technical tab give the real proportion; nothing is hidden.

## 4. The network is a toy

- 5 stations, 2 depots, 9 trains (34 cars), a fictional track plan, simulated seconds and arbitrary units. No real operating data, no claim of representativeness.
- Timetables: journey time × 1.08 + 7 s, **re-anchored at the first stop of the list** (the terminus absorbs the accumulated delay). Delays therefore do not propagate indefinitely: the observed punctuality (about 95% over one simulated hour, seed 1, local controller) is more flattering than on a real network.
- Synthetic passenger demand, drawn from a fixed-seed generator.
- Rerouting only when a track is closed and the plan offers an alternative; otherwise the train waits for reopening. A failed level crossing can still be crossed at reduced speed.
- Rules of the local controller, written by hand and never optimised. **Holding** a train: at least 10 connecting passengers, feeder expected within 20 s and departure not already more than 60 s late; the wait lasts 15 to 30 s depending on pressure. **Putting the reinforcement into service**: about 260 passengers waiting in total, threshold adjusted by pressure (260 × (1.1 − 0.15 × pressure)), or 110 in a single station. These are game assumptions, neither measurements nor optima.
- **Not a railway safety system.** The validator checks the consistency of the simulation (collisions, reservations, switches, barriers, speeds, movement authority); no test establishes anything about a real network.
- Reproducibility: in local mode, a fixed seed replays the same game ("Restart" keeps the current seed; only the incidents triggered by hand differ). With Azure, latency and answers vary from one game to the next. The decorative snow is the only use of `Math.random` and does not influence the simulation.

## 5. Interface and measurements

- **Languages**: French and English only; any other browser language falls back to French; there is no right-to-left layout. The English texts were written together with the French ones by the authors of the application, not by a translation service, and have not been reviewed by a native speaker. Train names and identifiers are never translated, and technical error details meant for developers stay in French. Calls already made keep the language they were sent in, so switching language in the middle of a game leaves the Technical tab with both.
- **Language and model**: the model-facing texts exist in both languages and were checked live in small samples (see [MODEL.md](MODEL.md#language-of-the-requests)). Choices and probabilities can differ from one language to the other for the same state, so a comparison between languages is not a benchmark. A custom instruction typed in a language other than the interface's was not measured.
- **Smoothness**: the only measurement comes from Edge without a GPU (software rendering), 5 to 6 frames per second. It is not representative of a normal workstation and no measurement was made on a GPU. Below about 10 frames per second, simulated time advances more slowly than the displayed speed (the gap between two frames is capped at 0.1 s). The simulation computation is not at fault: 0.012 to 0.034 ms per step, measured outside the browser.
- **Hidden tab**: the browser suspends or slows down the animation and the simulation does not catch up on return.
- **Mobile**: the map is deliberately small (about 322 × 232 CSS px on the emulation tested), readable but reduced; the panels move below it, and the top bar re-flows on three rows below 640 px. Tested in screen emulation, not on a real device.
- **Bounded histories**: curves over 240 points (one point every 5 simulated seconds, that is 20 simulated minutes), at most 240 log events, 40 Azure exchanges in Technical.
- **Network pressure**: a scale from 0 to 2 ("0.4 out of 2 · low"), not a percentage.
- **Accessibility**: text contrast computed at 6.37:1 at least; the structural borders are discreet by design choice (about 1.82:1). No test with a screen reader.
- **Browsers**: only Edge (Chromium) has been exercised. Firefox and Safari have not.

## 6. Method

- **Vitest tests (100, in 11 files)**: decision contract and strict reading, Azure transport against the fake endpoint (key, Entra token, retries, timeouts, secrets), configuration, simulation (determinism, long-run safety, incidents, independent validator, external decisions: deadline, late answer, invalid answers), human desk and step-by-step review, local server (unconfigured and fake Azure), network, and the language layer (catalogue parity between the two languages, resolution order, requests built in both languages within the contract limits, server messages). The browser orchestrator has no unit test of its own: only the browser scripts below exercise it.
- **`npm run smoke`** (Playwright + Edge, Azure not configured): 46 checks out of 46, no console error. It covers the gift screen, the desktop and phone layouts, the six tabs and the language switch (English detection from the browser language, live switch, persistence, `?lang=` priority, retroactive translation of the journal, server messages in the chosen language). The script counts 43 `[data-train]` elements (34 cars and 9 labels) for 9 trains.
- **`npm run e2e:azure`** (same tooling, fake Azure): 35 checks out of 35, about 4 minutes. It drives the interface on an application server connected to the fake Azure and verifies: valid answers (chip, counters, `api-key` header, compact state, typed questions, exchanges from newest to oldest), 503 outages (visible fallback, pause without new requests, resumption on Azure), manual switch during an in-flight request (answer counted "Late" and ignored), a request slower than the browser timeout ("No answer in time"), zero safety violations, no leak of the dummy key. It revealed a real defect, fixed: the Technical tab opened the oldest exchange by default.
- `npm run e2e:policy` (two instructions on the same paused network, through the real server and a local test Azure) and `npm run e2e:human` (the human desk: general failure, simultaneous entry, contradictory order, A/B priority, confirmation, stop everything; on the fallback controller, or on the configured deployment with `--azure`) pass. All the browser scripts pin the French locale, except the English block of the smoke test.
- Against live Azure, browser scripts can fail for reasons that do not come from the application: the simulation clock is suspended while an answer is pending, and a transient DNS error on the Azure host is reported as a 502. For a deterministic run, start the server with an empty `AZURE_ENDPOINT` environment variable.
- What was not exercised in a browser: the natural deadline of a decision (about 6 real seconds at ×2). Under Edge's software rendering without GPU, the simulation advances too slowly to reach it in less than 12 s; the deadline and the late answer are covered by the simulation tests, the browser-side slowness by the 8 s timeout overrun.
- All of this takes place against a fake Azure or without Azure: it does not replace a real trial.
- Security: see [SECURITY.md](SECURITY.md) (no authentication of the local API beyond the loopback interface, unaudited dependencies).

## 7. First real trial: what to check

1. Fill in `.env` (see the [README](../README.md)), restart `npm start`, open **Technical → Test the Azure connection**.
2. Read the raw response and compare the shape of the probabilities with [MODEL.md](MODEL.md).
3. Let the simulation run and observe the average latency and the share of "Azure", "Fallback" and "Timeout" decisions. If Azure is too slow for the deadline, lower the speed.
4. Check on the Azure side the identity used, the rights and the quotas of the deployment.
