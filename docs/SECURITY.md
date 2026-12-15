# Security

English · [Français](SECURITY.fr.md)

Scope: a demo that runs **locally on a personal workstation** by default. A hosted mode exists for the public demo (see [Hosted mode](#hosted-mode)); it is still a demonstration, not a service to rely on. This document says what is protected, how, and what is not.

## What is protected, and against what

| Asset | Threat considered |
|---|---|
| The user's API key or Entra identity | Leak to the browser, the logs or another host |
| Quota and cost of the Azure deployment | Calls triggered by a third-party web page or in bursts |
| Consistency of the simulation | An incorrect, out-of-list or stale answer from Azure |
| Browser | Injected content, requests coming from another origin, DNS rebinding |

Out of scope: a malicious local process or another user of the same machine (see [Residual risks](#residual-risks)).

## Guards of the local server (`src/server/app.ts`, `config.ts`)

| Guard | Effect |
|---|---|
| Listens on the loopback interface only | A `HOST` other than 127.0.0.1, localhost or ::1 is refused at startup, with a note displayed |
| Host list: `127.0.0.1`, `localhost`, `[::1]`, with the right port | Any other value of the `Host` header gets **421**: blocks DNS rebinding |
| `POST`: `Origin` (if present) on the same host as `Host`, header `X-Decision-Rail: 1`, no `Sec-Fetch-Site: cross-site` | Otherwise **403** `bad_origin`: a third-party page cannot trigger a call. No CORS header is emitted |
| `Content-Type: application/json`, body of 64 KB at most, strict validation (`validateRequest`) | Malformed or oversized requests are refused |
| Rate limiting of the calls that would reach Azure: a token bucket of 3 requests per second (burst of 4), 2 simultaneous calls, probe at most every 4 s | **429** `busy`, before anything is sent to Azure |
| HTTP server timeouts: request 30 s, headers 10 s | Slow connections are cut |
| Static files: `GET` and `HEAD` only; path decoded then resolved under `dist/client` | **400** (invalid encoding or NUL byte), **403** (path leaving the folder), **404** (missing file), **405** (other method): nothing is read outside the served folder. An unknown path without an extension returns `index.html` |
| Response headers | `Content-Security-Policy` (below), `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Cross-Origin-Resource-Policy: same-origin`, `X-Frame-Options: DENY`, `Cache-Control: no-store` on the API |
| `X-Lang` request header (`fr` or `en`), then `Accept-Language` | Only chooses the language of the messages the server returns (errors, status text). Parsed by `parseLang`: only `fr` and `en` are accepted (a region suffix such as `en-GB` is ignored), any other value is ignored. It is never forwarded to Azure and never echoed into a response |

Content policy: `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`. No third-party resource is loaded: the fonts are served locally. The source code uses neither `eval`, nor `new Function`, nor `innerHTML`, nor `dangerouslySetInnerHTML`.

The language choice lives in the browser only: `localStorage` key `reseau-de-noel.lang` (value `fr` or `en`) and the optional `?lang=` address parameter, which goes through the same strict parsing: only the parsed value (`fr` or `en`) is ever used, and it is the only thing written back to the address.

## Secrets and identity (`auth.ts`, `config.ts`)

- Secrets are read by the server only (`.env` or environment variables). `.env` is ignored by git; `.env.example` contains no secret value.
- They never go to the browser: `GET /api/status` exposes only the host of the endpoint, the deployment name, the authentication mode, the state, non-secret notes and counters.
- Microsoft Entra tokens are kept **in memory** (cache with a five-minute margin, simultaneous calls merged); the application writes none to disk (the cache of `az login` itself stays managed by Azure CLI). A 401 triggers a single renewal.
- `redact()` removes JWT tokens, `Bearer …` and the configured API key from error messages (Azure or Entra) before they reach the interface.
- Logging: the server writes to the console only its startup banner and its startup errors. No request, no state and no response body is logged.
- Recommendation: prefer Microsoft Entra ID (`az login`) over an API key. `AZURE_AUTH_MODE=cli` uses the identity of `az login` without going through the whole `DefaultAzureCredential` chain, which could pick another identity; `AZURE_TENANT_ID` pins the directory. The identity should only have the right to call the model on this resource.

## Outbound traffic to Azure (`azure.ts`)

- **A single destination**: the origin of `AZURE_ENDPOINT` (https required; http tolerated only towards the loopback interface, for tests) and the fixed path `/providers/microsoft/v1/systemone`. The browser chooses neither the address, nor the model, nor the headers.
- `redirect: 'error'`: no redirect is followed, so the credentials cannot be sent to another host.
- 9 s per attempt, 3 attempts, 15 s in total; retries only on 429, 5xx and network errors, with a bounded wait (`Retry-After` is honoured within that limit).
- The model called is always the **configured deployment**. There is no automatic switch to another model or another deployment; after failures, the local controller takes over, then the same deployment is tried again.

## Untrusted inputs, on both sides

- **Server**: the state and the questions coming from the browser are re-validated and bounded (8 questions, 12,288 bytes of state, capped text sizes) before anything is sent.
- **Client**: what comes from Azure is strictly normalised, then goes through the decision guards (allowlist, fairness, feasibility, staleness). An answer executes nothing: it chooses among options that the application itself proposed.
- **Limited free text.** Two text boxes feed the model: the custom instruction (480 characters at most, added to the `instructions` of the next questions) and the desk sentence (420 characters at most, sent as `state.order`). Apart from them, the state contains only names produced by the simulator (trains, stations, incidents, the scenario sentence), in the language of the interface. Both boxes are length-limited in the browser, and the server re-validates every request (instructions of 1,200 characters, state of 12,288 bytes). Decision 1.1 has no tools and returns only typed answers, so a hostile instruction can at worst bias a choice among options that the application proposed; the answer then goes through the decision guards, and the safety validator never reads the instruction. A state forged by a direct call to the API cannot make the model produce anything other than a typed answer either.

## Safety of the simulation

The safety validator (`safety.ts`) never consults the decision controller: it re-reads the physical state and triggers a 5 s emergency stop in case of a collision, a missing reservation, a misplaced switch, a raised barrier, an authority overrun or an overspeed. The tests require zero violations in normal operation, including with an adversarial decider. This holds **for the simulation**: it is not a railway safety system. The language of the interface has no influence on it (a test checks that building a request leaves the simulation in the same state in both languages).

## Hosted mode

With `PUBLIC_HOSTS` set (a comma-separated list of DNS names; an invalid name is reported as a non-secret configuration problem), the server listens on `0.0.0.0` by default and accepts these names in the `Host` header (any port) in addition to the loopback names. Everything else is unchanged: origin check and `X-Decision-Rail` header, body and state limits, global rate limit, content policy and response headers.

`infra/` (Bicep) creates a Linux App Service (HTTPS only, TLS 1.2 minimum, FTPS disabled) with a system-assigned managed identity, `AZURE_AUTH_MODE=entra`, and gives that identity the "Foundry User" role on the Foundry resource: no key is stored. What remains true on a public instance:

- The API is **anonymous**. The rate limit (3 requests per second, burst of 4, 2 simultaneous calls) is global, shared by all visitors: one visitor can use all of it, and every call consumes inference on the deployment.
- There is no per-visitor authentication and no per-visitor quota.

## Residual risks

1. **No authentication of the local API** beyond the loopback interface, the host list and the dedicated header. Any local process, and any other user of a shared machine, can call `/api/decision/*` and consume the configured quota or identity, within the rate and size bounds above. Avoid: port forwarding, tunnels or any exposure of port 4747. In hosted mode the same applies to the whole Internet (see above).
2. **`style-src 'unsafe-inline'`**: needed by the inline styles of the SVG and of React. Scripts remain limited to `'self'`.
3. **Unaudited dependencies**: `npm audit` has not been run. `package-lock.json` is versioned; `@azure/identity` is the sensitive dependency.
4. **Clear-text API key** in `.env` (ignored by git) if this mode is chosen.
5. **HTTP without TLS** on the loopback interface, which is usual for a local workstation. The hosted mode is HTTPS only.
6. **Real Azure calls were made with Entra authentication only** (the Azure CLI identity locally, the managed identity on the hosted demo). The `api-key` header mode has only been exercised against the fake Azure of this repository's tests.
