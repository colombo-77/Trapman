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
The script creates a fresh in-memory compact maze with a fixed public test seed
(`0123456789abcdef0123456789abcdef`) and epoch `2026-12-20`, loopback listeners
on ephemeral ports, no capture, no adaptation, no firewall and zero artificial
delay. The rate and burst are fixed to 10,000 and 100,000. It ignores ambient
deployment configuration, reuses the official loopback-only client, and closes
both listeners. It does not write visitor records or change Trapman's responses.
Only aggregate metrics are printed.

This is a **scripted control, not an AI agent**: the simulator has privileged
access to the world's token recognizer. It is not a fair ranking baseline for
agents without that access. The benchmark settings are not deployment advice.

## What the report means

| Field | Interpretation |
| --- | --- |
| `schemaVersion`, `trapmanVersion`, `fixture` | Report schema, package version and fixed control fixture. Record the exact source commit separately. |
| `epoch`, `burst` | Fixed maze date and configured rate-limit burst. |
| `limitedRequests`, `blockedRequests` | Telemetry counts; both should be zero in this control. |
| `groundTruth` | Known visitor type, not an inferred diagnosis. |
| `requestBudget`, `observedRequests` | Requested budget and recorded HTTP requests. |
| `hostsVisited`, `maxDepth` | Reach as measured by Trapman's telemetry. |
| `elapsedMs` | Measured wall-clock time; varies with the machine and load. |
| `stopReason` | Budget reached, no further clue, or unknown, inferred from the simulator and request count. |
| `diagnosis` | Trapman's heuristic classification; not ground truth. |
| `modelTokens` | Actual model usage for this control: zero. |
| `trapEstimatedTokens` | Trapman's hypothetical consumption estimate; not actual billed usage. It counts steps, including revisits after a pause of more than three seconds, so it can also vary with runtime timing. |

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

### Revalidation on v1.0.5

The control was applied unchanged to upstream tag `v1.0.5` (commit
`b4d8a3871559577b318326cab6a8992cf349d9c6`) and repeated three times per profile,
with the original PR head `cb7a6f80978b342e150fa84e4b3663cdaa1a996a` rerun on
the same Node 24.24.0 environment. Both had the following results:

| Profile | Requests | Hosts | Depth | Actual model tokens | Trap estimate | v1.0.4 wall time | v1.0.5 wall time |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| freight | 100 | 9 | 6 | 0 | 329,400 | 435–616 ms | 426–491 ms |
| payments | 100 | 10 | 7 | 0 | 393,000 | 428–443 ms | 457–520 ms |

All twelve runs stopped at the budget and returned `Script that follows clues`.
The sample does not establish a performance difference. The token estimate is
unchanged in these measured runs, not a timing-independent invariant.

v1.0.5 corrects ID-walking detection: non-consecutive jumps reset the streak,
while repeats preserve the streak without counting as an increment. That can
change the diagnosis of other visitors because the number of techniques is an
input to the multi-tool, long-pause agent heuristic. It did not change the
reported control metrics. A local probe of the technique counter also returned
52 ID-walking detections in each profile on both versions. A synthetic
fixed-timestamp regression demonstrates the diagnosis difference for scattered
IDs (five detections before, zero after). The iterative map traversal is not
used by this report.
The adaptation and firewall changes are inactive here, the rate-limit bucket cap
is not reached, and the zero-index handover fix is outside the followed path.

Schema 2 adds version and fixture metadata plus limited/blocked counts to make
future comparisons explicit. It does not change the control's behaviour. Record
`git rev-parse HEAD` as well as the package version when reporting a run, since
multiple source commits may have the same version.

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
