# The model: typed questions, not a chat

English · [Français](MODEL.fr.md)

This document explains what the application asks **Microsoft-Decision-1.1**, what the model returns, and what the application does with it. Reference for the API: the [Microsoft Decision documentation on Learn (Foundry Models)](https://learn.microsoft.com/en-us/azure/foundry/foundry-models/how-to/use-foundry-models-microsoft-decision).

> The JSON excerpts below are **requests produced by the demo's engine** (seed 1, English interface). The contract is tested offline against a fake Azure; the connection, the desk orders and the instruction examples were also exercised on a real deployment, in both languages (see [Language of the requests](#language-of-the-requests)).

## Language of the requests

The interface language (French by default, or English; see the [README](../README.md#languages)) decides the language of everything the application writes **for the model**: the scenario sentence and the place names in `state`, the `instructions` of each question, the `criteria` descriptions, the score levels (`faible` / `moyenne` / `forte` or `low` / `medium` / `high`) and the example instructions ("metaprompts"). The request is built when it is sent, in the language selected at that moment.

What is **not** translated: identifiers (`d0001`, `F1`, line codes), train names (`O-Flocon`, `E-Comète`, `F-Hotte-1`, `R-Lutin`…), the keys of the answers (`choice`, `true` / `false`, `first` / `second` / `together` / `unclear` / `stop`) and every number. The application reads a `choice` by its identifier and a `score` by its **index** in the list of levels, so translating a description or a level label can never change how an answer is interpreted.

- A **custom** instruction is sent exactly as typed, whatever the interface language. A **preset** instruction is sent in the current language.
- Changing the language only affects the *next* requests. An exchange that was already sent keeps the language it was sent in; the Technical tab shows it as it left the browser.
- The safety rules, the reservations and the validators are deterministic and do not depend on any language.

What was checked on the real deployment (the same demo deployment for both languages; small samples, not a benchmark):

| Check | French | English |
|---|---|---|
| Reference conflict F1 / F2 with opposite instructions ("Priority to F1" then "Priority to F2"), 3 calls each | 6/6 choices follow the instruction | 6/6 choices follow the instruction |
| Desk sentences (`intent`: first, second, together, contradictory, stop) | 5/5 | 5/5 |
| Third call (`verdict` + `impact_A` / `impact_B`) | valid answer | valid answer |

A different phrasing, a mixed-language instruction or a different deployment may behave differently: the application never relies on the model alone (see [How the application reads the answers](#how-the-application-reads-the-answers)).

## The operator's order

Ordinary arbitrations stay automatic. Only a general failure of the central control desk opens a human recovery file.

The desk sends the sentence as typed (French or English), the two trains and the shared zone. The `intent` question asks what the operator meant, not what is safe: `first`, `second`, `together`, `unclear` or `stop`. For example, "Let F1 and F2 in at the same time" (or "Fais entrer F1 et F2 en même temps") returned `together` on the real deployment. That is a correct interpretation **and a passage order that is refused**: both trains claim the same reservation. The percentage on screen is about the interpretation of the text, not the probability of an accident.

The simulator separately provides the reason, the trajectory and, if observed, the time of the virtual contact. A contradiction or a disagreement about priority never gives a green light. Without an explicit reading, a missing probability or one below 70% requires a rewording. When Azure is not used, only the instructions recognised locally (in either language) are interpreted. Even an admissible order requires human confirmation and a new check of the reservation.

## Metaprompt and history

A custom policy completes the `choice` or `noul` instructions of the next operating arbitrations; it is not applied to the pressure score, to human recovery orders or to safety checks. A question that has already been sent keeps its instruction. The log keeps the raw choice, the distribution and the action actually applied. For a binary question, "no" is `1 − noul`; for a `choice`, an option without a probability stays unfilled, and the confidence is never converted into a probability.

The **Line catch-up** preset completes the instruction of each request with the most delayed lines, their trains and the network's mean delay. `state.lineHistory` gives, for each `lineId`, the number of arrivals and the cumulative mean delay since opening (`null` if there is no arrival). When at least two lines are measured and their means differ, the highest ones (to the second) are targeted. The model remains free to choose among the feasible options; the objective does not guarantee a lower delay and never replaces the fairness rule. The instruction kept in the history is the one that was sent, not the one the current statistics would produce.

In **Step by step** mode, the simulation freezes as soon as a priority, connection or reinforcement decision opens. The comparator keeps the real state, the options and the deployment identical; only the instruction varies. Decision 1.1 is called automatically three times: once per instruction (A and B, in parallel), then a third time with the `verdict` question to decide between A and B, together with two score questions `impact_A` / `impact_B` that predict the effect of each instruction on the network delays. No local projection is used. On the map, a beacon marks the contested section or switch, circles the trains involved and shows "DECISION PENDING". Confirming A or B applies a single answer to the network through its guards. Choosing the local controller produces no probabilities. The pressure score alone never triggers a pause.

Each instruction is always attached to the question's instructions, even the "Balanced" one that stays implicit in Auto mode. Editing an instruction cancels the trial in progress, so the displayed result always matches the visible text. The **Decision 1.1 call details** pane shows, for A, B and the tie-break, the instructions sent (the typed instruction is highlighted), the criteria, the JSON state, the raw response and the probability of each option as a percentage.

## What this model does

You send a **state** (a JSON object or a text) and a set of **named questions**. For each question, the model returns a **typed** answer. It generates no text: there is no explanation, no justification, no dialogue. Three types:

| Type | What you send in `criteria` | What the model answers |
|---|---|---|
| `choice` | An object `{ option_id: description }` | The selected option (`choice`), with its probabilities when provided |
| `score` | An ordered list of levels, from lowest to highest | A `score` (mean of the level indices weighted by the probabilities), the probabilities per level, a legend |
| `noul` | Optional: `{ "true": "…", "false": "…" }` | `noul`: the probability that the statement is **true** |

What the demo uses from the answers: the selected option (`choice`), the expected score (`score`) and `noul` compared with the 0.5 threshold. The probabilities and the confidence are read, checked and **displayed** (Technical tab), but they are not used to rank the options.

## The HTTP call

```http
POST {AZURE_ENDPOINT}/providers/microsoft/v1/systemone
api-key: <key>                      # or: Authorization: Bearer <Entra token>
Content-Type: application/json

{
  "model": "<DEPLOYMENT_NAME>",
  "state": { … },
  "questions": {
    "<name>": { "type": "choice" | "score" | "noul", "instructions": "…", "criteria": … }
  }
}
```

- Authentication: `api-key` header, or a Microsoft Entra ID token with the scope `https://cognitiveservices.azure.com/.default`.
- `model` is the **deployment name**. It is added **by the server**; the browser only sends `state` and `questions` to `POST /api/decision/evaluate`.
- The response contains an `answers` object, one entry per question asked.

## What the application sends

The state (`state`) summarises the network at the time of the request: `scenario`, `clock`, `snow`, `trains` (identifier, class, phase, position, load, delay, waiting…), `stations` (waiting passengers, surge), `incidents`, `kpi` and `decisions` (the submitted decisions, with their facts). It weighs about 2.7 to 2.8 KB for nine trains; the cap is 12,288 bytes (above it, `stations` and `incidents` are removed).

Each open decision of the engine becomes **a question whose name is the decision identifier** (`d0009`…). The instructions are written in the interface language (the excerpts below are the English version; the French version has the same structure and the same identifiers). Four kinds of questions exist.

**Priority** (`choice`): a track conflict between several trains, simulated time 343 s.

```json
{
  "type": "choice",
  "instructions": "Several trains want the same stretch of track near South-west switch. Choose the single train that should be cleared first; the others wait their turn. Weigh predicted lateness, time already spent waiting, service class (express before omnibus before freight), passenger load and the overall network state. Answer with one of the listed train ids only.",
  "criteria": {
    "E1": "E-Comète (E1): express service on North–South express; predicted 8 s late; has already waited 15 s for clearance; carries 40/90 passengers; heading to Holly Green.",
    "F1": "F-Hotte-1 (F1): freight service on Gift freight; predicted 26 s late; has already waited 8 s for clearance; carries 20 gift crates; heading to Holly Green.",
    "F2": "F-Hotte-2 (F2): freight service on Gift freight; predicted 0 s late; has already waited 7 s for clearance; carries 29 gift crates; heading to North Star."
  }
}
```

**Connection** (`noul`): hold a train at the platform for a feeder, time 114 s.

```json
{
  "type": "noul",
  "instructions": "Train O2 is at the platform in North Star. About 10 passengers from E1 could transfer to it, but E1 is still 10 s away. Holding delays O2 (already 0 s behind its departure time) and the services behind it. Should O2 be held for at most 18 s? True means hold for the connection; false means depart on time.",
  "criteria": {
    "true": "Hold the train at the platform until the feeder arrives (bounded wait).",
    "false": "Depart on schedule without waiting for the connection."
  }
}
```

**Reinforcement** (`noul`): send out the spare train, time 25 s.

```json
{
  "type": "noul",
  "instructions": "The spare train R1 is parked at the depot. 106 passengers are waiting across the network (24 at North Star). Should it enter service now to add capacity? True means send it out; false means keep it parked.",
  "criteria": {
    "true": "Send the spare train into service now.",
    "false": "Keep the spare train parked at the depot."
  }
}
```

**Network pressure** (`score`, name `pressure`): asked every 15 s of operation.

```json
{
  "type": "score",
  "instructions": "Rate the current overall pressure on the network from the state: passengers waiting in stations, train lateness, incidents and snow. Low is calm, medium is busy but manageable, high means crowded stations or serious disruption.",
  "criteria": ["low", "medium", "high"]
}
```

Limits of the contract on the application side (`LIMITS` in `src/shared/decision/contract.ts`): at most 8 questions per request, 8 options per choice, 2 to 10 levels per score, instructions of at most 1,200 characters, criteria of 400, a state of 12,288 bytes, level labels of 80. A question name matches `^[A-Za-z0-9_-]{1,64}$`, an option identifier `^[A-Za-z0-9_.:-]{1,64}$`. The server re-validates everything, even what comes from its own browser. A custom instruction is capped at 480 characters; a test checks that every preset, the verdict request and a worst-case 480-character instruction pass this validation in both languages.

## How the application reads the answers

1. **Strict normalisation** (`normalizeResponse`). Every question asked must have an answer of the right type; a `choice` must belong to the proposed options; the probabilities must be in [0, 1]; the score stays within the scale; `noul` is a probability. At the slightest deviation, **the whole response is refused** (`invalid_response`), the local controller takes over and the reason is displayed. The application does not "fix" a doubtful answer.
2. **Interpretation** (`interpret`). `choice` → train identifier; `noul ≥ 0.5` → true; `score` → expected value. For pressure, the score is bounded to 0–2 and stays attributed to Azure for 30 s, then the application recomputes the pressure locally until a new answer arrives.
3. **Guards specific to each decision** (`decisions.ts`), which have the last word:
   - *priority*: the answer must name a train in the conflict, otherwise it is rejected and the local fallback applies; a train that has been waiting for more than 45 s goes first whatever the model answers (the decision is then marked "rejected", with the reason); if the chosen train no longer has a feasible section, the next best candidate is served ("stale");
   - *connection*: a boolean answer is required; it is discarded if the awaited train is no longer in the window (arrival within the waiting time plus 6 s);
   - *reinforcement*: a boolean answer is required; discarded if the spare train is no longer at the depot.
4. **Summaries written by the application.** Texts such as "Priority to…" or "… waits for the connection from…" are produced by the demo from the decision that was applied. **They are not an explanation from the model**, which provides none. The Technical tab separates "State sent", "Model response" (raw response, probabilities, request identifier, durations) and "Application reading". These summaries are stored without a language and rendered in the current interface language, so they change with the language selector; the raw exchange does not.

## Who answers, and how you can tell

| Source | When | What you see |
|---|---|---|
| Azure Decision 1.1 | Azure selected, configured, valid and timely answer | "Azure Decision 1.1" badge, decisions marked "Azure" |
| Local fallback controller | User's choice, Azure not configured, outage, open circuit breaker, refused answer | "Local fallback controller" badge, decisions marked "Fallback" |
| Timed out | The answer did not arrive before the simulated deadline | Decisions marked "Timeout"; the log says "Local fallback controller (timed out)" |

The local controller is a simple rule (scores and thresholds described in the [README](../README.md)), not an AI model. It is never presented as one, including in the logs and in the per-source indicators.

## What remains to be confirmed on a real deployment

- The shape of the `choice` probabilities observed on the demo deployment is compatible with [0, 1]. Check the responses when changing deployment or version.
- The **real latency** and the behaviour under rate limiting: the timeouts (9 s per attempt, 15 s in total, 8 s on the browser side) are cautious choices, not measurements.
- The "Test the Azure connection" button sends a single minimal `choice` question; it is the simplest way to check the deployment before letting the simulation use it.
- The language comparison above covers two languages and a handful of calls. It shows that the instructions work in both; it does not show that the model reasons identically in French and in English.
