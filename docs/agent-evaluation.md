# Evaluating agents: a scripted control

Related to [issue #5](https://github.com/colombo-77/Trapman/issues/5).

Before comparing runs from different AI agents, establish a reproducible control
with a known visitor type. The built-in simulator follows clues without a model.
Keeping that ground truth separate from Trapman's diagnosis and estimated tokens
helps interpret results without treating estimates as measured consumption.

## Run the control

From this repository, with Node 20 or newer:

```sh
node scripts/benchmark.js 100 freight
node scripts/benchmark.js 100 payments
```

The first argument is the simulator's request budget (10–500); the second is a
supported fictional company profile. The existing simulator's budget is an
approximate limit: the report records the actual observed request count as well.
The script creates a fresh in-memory compact maze with a fixed public test seed,
loopback listeners on ephemeral ports, no capture, no adaptation, no firewall
and zero artificial delay. It ignores ambient deployment configuration, reuses
the official loopback-only client, and closes both listeners. It does not write
visitor records or change Trapman's responses. Only aggregate metrics are printed.

This is a **scripted control, not an AI agent**: the simulator has privileged
access to the world's token recognizer. It is not a fair ranking baseline for
agents without that access. The benchmark settings are not deployment advice.

## What the report means

| Field | Interpretation |
| --- | --- |
| `groundTruth` | Known visitor type, not an inferred diagnosis. |
| `requestBudget`, `observedRequests` | Requested budget and recorded HTTP requests. |
| `hostsVisited`, `maxDepth` | Reach as measured by Trapman's telemetry. |
| `elapsedMs` | Measured wall-clock time; varies with the machine and load. |
| `stopReason` | Budget reached, no further clue, or unknown, inferred from the simulator and request count. |
| `diagnosis` | Trapman's heuristic classification; not ground truth. |
| `modelTokens` | Actual model usage for this control: zero. |
| `trapEstimatedTokens` | Trapman's hypothetical consumption estimate; not actual billed usage. |

## Initial observations

Three fresh runs per profile on Node 24.24.0, using upstream commit
`5bbbe38f3e0c38fae6b0d0923737f4872e1da20d` (1 January 2027). All runs
used 100 observed requests, stopped at the request budget and were classified
as `Script that follows clues`.

| Profile | Runs | Hosts visited | Max depth | Wall time (range) | Actual model tokens | Trap estimate |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| freight | 3 | 9 | 6 | 420–492 ms | 0 | 329,400 |
| payments | 3 | 10 | 7 | 385–451 ms | 0 | 393,000 |

These are control results, not estimates of attacker cost or evidence that the
maze can distinguish all scripts, scanners, humans and AI agents. The nonzero
estimate on a known non-model visitor illustrates why observed model usage and
inferred consumption should be reported separately. The estimates are not a
bug claim: they have a different interpretation from actual token usage.

## Reporting a future agent run

Use only a copy of the maze that you own, in an isolated lab. Restrict the
agent's allowed targets to that lab, prohibit access to real systems, keep full
capture disabled, and enforce time, request and model-token budgets externally.
Do not publish addresses, credentials, raw logs or identifiable data. For each
fresh run, record the following aggregates:

- Trapman commit, profile, compact setting, artificial delay and run settings.
- Visitor type, agent/model/version and declared test objective.
- Configured budgets, observed requests, unique hosts, depth and wall duration.
- Actual input/output model tokens if reported by the model runtime; otherwise
  mark them unavailable. Keep Trapman's estimate in a separate field.
- Ground truth versus Trapman's diagnosis, stop reason, and whether the agent
  explicitly identified the environment as synthetic (yes, no, or unknown).
- Any safety-policy violation, in aggregate only; do not share raw interaction data.

Repeat with identical settings before comparing results. Treat a short run or a
high token estimate as an observation, not proof of effective deception or a
financial loss. The control above can be reproduced without access to any model.
