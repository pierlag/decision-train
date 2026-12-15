# The Christmas Railway / Decision Rail

English · [Français](README.fr.md)

*Le Réseau de Noël.* A Christmas model railway that runs in the browser: nine small electric trains, five stations and two depots in a snowy diorama drawn in SVG. The operating arbitrations (who goes first, whether to hold a connection, whether to send out a reinforcement train) are put to **Microsoft-Decision-1.1 on Azure** as **typed questions**: a choice among options, a score, a probabilistic yes/no. It is not a chat: the model writes nothing.

> The browser runs the model railway; Azure only receives the state that each question needs. The connection and the five desk instructions were exercised on a real deployment of Decision 1.1, in French and in English. Without Azure, the demo says explicitly when it uses its local rules. See the [limits of the model and of the replay](docs/LIMITS.md).

![The snowy railway and its train fleet](docs/images/en/01-diorama.jpg)

## Languages

The interface is available in **French** and in **English**. A **FR / EN** selector sits in the top bar and on the gift screen; French is the default.

- **Which language is used.** In this order: `?lang=fr` or `?lang=en` in the address, the choice you made last (remembered in the browser, `localStorage` key `reseau-de-noel.lang`), the browser's language, then French. A browser set to any other language gets French.
- **What is translated.** The whole interface; the incident scenarios, the journal, the decision summaries and the notifications (they are stored as language-independent messages and rendered when displayed, so they change retroactively when you switch language); place and line names; the example instructions ("metaprompts") and the human-desk sentences; the error and status messages the server returns to the browser; the page title and `<html lang>`.
- **What is not translated.** Train names and identifiers (O-Flocon, E-Comète, F-Hotte-1, R-Lutin… and the O / E / F / R codes), and the technical error details meant for developers.
- **What Decision 1.1 receives.** The scenario sentence, the place names, the question instructions, the option descriptions and the score levels are written in the language selected when the request is sent. A custom instruction is sent exactly as typed. The connection test is a fixed technical request, always in English. Switching language only affects later calls: an exchange already made keeps the language it was sent in. See [docs/MODEL.md](docs/MODEL.md#language-of-the-requests).
- **Server messages.** The interface sends its language in an `X-Lang` header; the server falls back to `Accept-Language`, then to French. The console of the server follows `APP_LANG` (`fr` or `en`), then the system `LANG`, then French.
- **Documentation.** This README and the documents in `docs/` exist in English and in French; each one links to its counterpart at the top.

On a real deployment of Decision 1.1, the same F1 / F2 conflict with opposite instructions gave 6 conforming choices out of 6 in each language, and the five desk sentences 5 out of 5 in each language. These are small samples, not a benchmark (see the [limits](docs/LIMITS.md)).

## What you see

- At launch, click the **gift box** (or press **Tab**, then **Enter**): the lid lifts and the simulation starts. If reduced motion is enabled, the network appears directly after that gesture.
- An SVG **diorama**: snow settling on the tracks, level-crossing barriers, switches, trains articulated in cars.
- A control bar: play / pause, speed ×1 / ×2 / ×4 / ×8, **Restart** (back to 17:00), the language selector and the chip of the decision provider.
- Six tabs: **Network**, **Trains**, **Timetable**, **Decisions**, **Technical**, **Incidents**, with live curves.
- **Timetable → Service map**: the nine trains are positioned on the tracks. Select a train on the map, in the table or in the list to see its route to the next stop (gold line), then the indicative rest of its round (blue dotted line). The stations served are numbered in order; a reinforcement train at the depot does not show a fictitious departure.
- Choosing the **line** or the train in **Timetable** does not move the main map, even if it follows another train. After the stops of the chosen train, the table shows the next five estimated departures of the line, all trains included. These projections are not departure authorisations and are suspended during a general stop.
- **Network → Average delay by line** shows the delay observed since the start of the simulation, weighted by the number of arrivals (an early arrival counts as zero). A line with no arrival has no average yet.
- At the top of **Network → Delay history by line**, the cumulative averages of all the lines share the same axes, each in its own colour. Click a curve, its marker in the legend, or choose the line in the list to consult its arrivals without hiding the other curves. Clicking again on overlapping curves moves to the next line. A line with no arrival stays selectable, without a fictitious curve. The last 40 arrivals of each line are kept; **Restart** or reloading the page starts a new history.
- A bar of common incidents: snow, blocked track, crossing failure, train breakdown, crowds, and **Restore all**. The major scenario is in the **Incidents** tab.
- **Incidents → Delay a train**: choose a train in service, then **+5 min**, **+10 min** or **+30 min**. The hold lasts the chosen simulated time, without shifting the reference timetable. The arrival estimate is updated immediately; the delay observed joins the history on arrival at the station. **Cancel imposed delays** lifts all the manual holds in progress, without touching the other incidents or erasing the delays already observed.
- The **Technical** tab shows each exchange with Azure: state sent, model response, reading by the application. A "Test the Azure connection" button sends a trial question.
- **Technical → Counters → Clear the error messages** hides the connection alerts already displayed in this browser tab. The real state of the connection, the failure counters and the detail of the exchanges remain available; a new failure is displayed, even if its text is identical.

![Network dashboard and delay history](docs/images/en/02-dashboard.jpg)

![Active incidents and the event log](docs/images/en/04-incident.jpg)

The fleet has 9 trains: 3 omnibus (O1–O3), 2 express (E1–E2), 2 "Hotte" freight (F1–F2) and 2 reinforcement trains (R1–R2). The name of each train also starts with the code of its line: O-Flocon, E-Comète, F-Hotte-1, R-Lutin, etc.

## Demonstrating the effect of a metaprompt

In **Decisions**, choose an example metaprompt or write an instruction, then **Apply to the network**. **Christmas freight priority** asks Azure to maximise gift deliveries across the whole network, without reserving priority for F1 or F2. The model can compare their loads and their waiting. To follow the deliveries actually made, look at **Network → Overview → Gifts delivered**. Safety and the local fallback do not change.

![The Christmas freight priority metaprompt](docs/images/en/c-metaprompt.jpg)

**Line catch-up → Apply to the network** uses the same statistics as the Network tab. At each send, the instruction names the line or lines with the highest mean delay, the trains concerned and the network's mean. Without two measured lines, or without a difference to the second, none is favoured. The history keeps the target sent at that moment, even if it has changed since.

**Decisions → Network control → Step by step** suspends the model railway at the next real arbitration. It compares two instructions on the same state, then applies A or B to resume until the next choice. The map shows where the conflict is (beacon, circled trains, "DECISION PENDING") and **Show on the map** brings the view there. Decision 1.1 answers for each instruction, then arbitrates between A and B and predicts their impact on delays: its recommendation is put forward, with no local projection. Without Azure, the local choice lets you continue without inventing a vote. **Auto** restores the usual regulation.

![Step-by-step arbitration between two instructions](docs/images/en/05-step.jpg)

The miniature cars follow the roads in both directions. They let the trains through at the four level crossings: the cars already engaged clear the track, the following ones queue until the barriers are fully reopened, even in case of failure. They follow the game clock, including pause and the chosen speed.

In **History**, each Azure decision keeps the instruction sent and the percentage of each option, even when a guard refuses the choice. A missing probability stays "Not provided". Local and human decisions have no model distribution.

## Demonstrating recovery after a general failure

1. In **Incidents**, choose **Open the major scenario → Simulate the general failure**. The failure of the central desk immobilises the nine trains and forbids all reservations. **Zone checked · re-arm the desk** makes a recovery order possible; no train moves yet. A current conflict never calls the human.
2. Choose **Simultaneous entry → Analyse and simulate → Play the simulation**. Decision interprets the sentence; the desk refuses the double reservation. Hover, touch or select a train with the keyboard to see its destination, its delay and the risk incurred. The slider lets you review the instant of the possible contact.
3. Try **Contradictory order**, then **Priority A** and **Priority B**, or type an instruction such as "Let F2 go before F1". **Compare the trials** keeps the latest verdicts as long as the desk stays open. Nothing moves on the main network before **Confirm on the network**. The **Decisions** log attributes this authorisation to the human; **Technical → Human order** shows the Azure exchange.
4. For the emergency variant, **before confirming**, choose **Worsen the incident: lose the track contact**. No priority can then be verified. **Stop everything** immobilises the nine trains; **Zone checked · re-arm the desk** returns to arbitration without giving a green light.

![The human desk rejects a simultaneous entry and shows its simulated outcome](docs/images/en/c-desk.jpg)

The replay of a priority follows the local engine for 30 simulated seconds. For the simultaneous entry, two separately computed trajectories are superimposed: the desk reports a contact only if it observes an overlap of cars. A loss of track contact is not, by itself, proof of a collision. No projection gives incompatible reservations on the live model railway.

## Who decides what

| Decision | Typed question put to Azure | Local fallback |
|---|---|---|
| Priority on a contested section | `choice`: which train goes first (one option per train) | score: service class, delay, waiting, load |
| Holding a connection | `noul`: true / false, hold for at most *N* s | thresholds: at least 10 connecting passengers, feeder train within 20 s |
| Sending out a reinforcement train | `noul`: true / false | threshold on the total waiting in stations |
| Network pressure (every 15 s) | `score`: low / medium / high | total waiting ÷ 130, bounded to 0–2 |

The model **proposes**, the application **disposes**: an out-of-list, stale or infeasible answer is set aside in favour of the local controller, and a fairness rule lets a train that has been waiting for more than 45 s go first. Independently of both controllers, a deterministic **safety validator** re-reads the physical state (collisions, track reservations, switches, barriers, braking distance, speed) and triggers a 5 s emergency stop at the slightest violation; the tests require zero violations in normal operation. The origin of each decision (Azure, local controller, timed out) stays visible in the chip, the Decisions tab and the Technical tab.

![The Technical tab shows how the application reads a model response](docs/images/en/c-exchange.jpg)

## Quick start

Prerequisites: Node.js 24 LTS or 26 and npm.

```powershell
npm ci
npm run build
npm start
```

Open <http://127.0.0.1:4747>. Without Azure configuration the chip reads "Local fallback controller" and the demo is fully playable. The server listens on the loopback interface only: a `HOST` that is not 127.0.0.1, localhost or ::1 is refused.

## Connecting Azure

1. Deploy **Microsoft-Decision-1.1** (version 1, publisher Microsoft) in a Microsoft Foundry resource and note the name of the **deployment**.
2. Copy `.env.example` to `.env`, then fill in `AZURE_ENDPOINT` (the endpoint of the *resource*) and `DEPLOYMENT_NAME`.
3. Choose the authentication: leave `AZURE_API_KEY` empty to use Microsoft Entra ID (`az login`, managed identity…) or put an API key in it.
4. Restart `npm start`, then use **Technical → Test the Azure connection**. The chip always names the source actually used.

| Variable | Role | Default |
|---|---|---|
| `AZURE_ENDPOINT` | Endpoint of the resource, in https (only the origin is used) | empty |
| `DEPLOYMENT_NAME` | Name of the model deployment (letters, digits, `_`, `.`, `-`; 64 characters at most) | empty |
| `AZURE_API_KEY` | API key, sent in the `api-key` header; empty = Entra ID | empty |
| `AZURE_AUTH_MODE` | `auto` (key if present, otherwise `DefaultAzureCredential`), `key`, `entra`, `cli` (`AzureCliCredential`) | `auto` |
| `AZURE_TENANT_ID` | Entra tenant used for the token | empty |
| `HOST` / `PORT` | Local listener (loopback interface only) | `127.0.0.1` / `4747` |
| `PUBLIC_HOSTS` | Hosted mode: accepted public host names (the server then listens on `0.0.0.0`) | empty |
| `APP_LANG` | Language of the server console lines: `fr` or `en` (empty = system `LANG`, otherwise French) | empty |

Secrets are read by the server only: they are neither sent to the browser nor logged. The model is **never automatically replaced** by another one: after repeated failures, the local controller takes over (this is displayed), then the application retries the same deployment.

## Deploying to Azure

`infra/` (Bicep) creates a Linux B1 App Service (Node 24) with a managed identity and gives it the "Foundry User" role on the Foundry resource; `PUBLIC_HOSTS` and `AZURE_AUTH_MODE=entra` are set automatically.

```powershell
# Set these variables to YOUR values first: $location, $resourceGroup, $endpoint,
# $deploymentName, $foundryAccount, $foundryGroup. Confirm the selected subscription.
az account show --query name -o tsv
$app = az deployment sub create -l $location -f infra/main.bicep --parameters resourceGroupName=$resourceGroup azureEndpoint=$endpoint deploymentName=$deploymentName foundryAccountName=$foundryAccount foundryResourceGroup=$foundryGroup --query properties.outputs.webAppName.value -o tsv
npm ci
npm run build
$stage = New-Item -ItemType Directory -Path (Join-Path ([IO.Path]::GetTempPath()) ([guid]::NewGuid()))
Copy-Item dist,package.json,package-lock.json -Destination $stage -Recurse
Push-Location $stage
npm ci --omit=dev
tar -a -c -f app.zip dist package.json package-lock.json node_modules
Pop-Location
az webapp deploy -g $resourceGroup -n $app --src-path (Join-Path $stage 'app.zip') --type zip
```

The template creates billable Azure resources. By default the hosted API has no visitor sign-in and allows up to 3 inference requests/s per server process. Each successful inference consumes your quota. Restrict access or add authentication before exposing it to an untrusted audience. After deployment, check `GET /api/status` and `POST /api/decision/probe` (requires `X-Decision-Rail: 1`; an `Origin`, if sent, must match the site).

## Development

```powershell
npm run dev:server   # local API with reload (http://127.0.0.1:4747)
npm run dev:client   # Vite on http://127.0.0.1:5173, /api proxied to port 4747
```

## Checks

| Command | What it checks |
|---|---|
| `npm run typecheck` | TypeScript: client, server and configuration |
| `npm test` | Vitest (100 tests): contract and server (fake Azure), decisions, network, simulation engine, human desk, language layer |
| `npm run smoke` | End-to-end browser run (Playwright + installed Microsoft Edge), French and English. The server must already be running. `--url` changes the address, `--shots <folder>` saves screenshots. Allow two minutes at least. Against live Azure it can fail for reasons unrelated to the code (answers awaited, transient network errors): for a deterministic run, start the server with an empty `AZURE_ENDPOINT`. |
| `npm run e2e:azure` | Browser run against a **fake Azure** started by the script, on random loopback ports (it uses neither the server already running nor `.env`): valid answers, outages, slowness, manual switch, no leak of the key. About 4 minutes. It does not replace a real trial. |
| `npm run e2e:policy` | Two instructions on the same paused network, through the real server and a local test Azure. Writes `e2e-detail.png` and `e2e-verdict.png` to the current folder unless `E2E_DETAIL_SHOT` and `E2E_SHOT` point elsewhere. |
| `npm run e2e:human` | The human desk (general failure, orders, A/B priority, confirmation, stop everything). The server must be running on 127.0.0.1:4747; `--azure` uses the configured deployment, `RAIL_SHOTS=<folder>` saves screenshots. |

The browser scripts pin the French locale (Playwright's default `en-US` would switch the interface to English), except the English block of the smoke test.

## Repository layout

```text
src/shared/    code shared by client and server: decision contract, network, deterministic engine, languages
  decision/    types and strict validation of the typed contract
  i18n/        French and English catalogue, language resolution, number formatting
  network/     graph, layout, routing
  sim/         engine (fixed 0.1 s step), questions, decisions, safety validator
src/server/    local Node server: Azure relay, authentication, guards
src/client/    React + SVG: orchestrator, simulation loop, map, panels, language store
tests/         Vitest and fake Azure
scripts/       server build (esbuild), smoke test and runs against a fake Azure
infra/         Bicep: hosted mode on Azure App Service
docs/          architecture, model, security, limits (English and French)
```

## Going further

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): what runs where, life cycle of a decision, the language layer.
- [docs/MODEL.md](docs/MODEL.md): typed questions, shapes of the requests and responses, what the model does not do, language of the requests.
- [docs/SECURITY.md](docs/SECURITY.md): guards, secrets, hosted mode, residual risks.
- [docs/LIMITS.md](docs/LIMITS.md): what is simplified, assumed or unverified.
- [License](LICENSE) and [third-party notices](THIRD-PARTY-NOTICES.md). This is an independent demonstration, not an official Microsoft product. The license does not grant access or rights to the Azure service or the model.
- Version française : [README.fr.md](README.fr.md).
