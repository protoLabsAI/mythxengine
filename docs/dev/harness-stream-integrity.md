# Harness stream integrity

`scripts/chat-harness.ts` is the evaluation harness. Its output is
treated as evidence that a run passed, so anything it quietly tolerates
becomes a claim nobody checked. #705 fixed the exit-code accounting; this
is the layer underneath it — whether the harness read a whole response,
and whether the evidence it reports covers the whole turn.

## A response is complete or it is a failure

The AI SDK's SSE transform emits `data: [DONE]` from its `flush()`, so
the marker is present exactly when the stream closed normally. A dropped
connection, a crash mid-turn, or a proxy cutting the response leaves it
absent. The harness now tracks it, and four conditions fail the run
rather than passing quietly:

| Condition                                          | Was                                       | Is                                             |
| -------------------------------------------------- | ----------------------------------------- | ---------------------------------------------- |
| Terminal `[DONE]` never arrived                    | Turn scored on whatever prose had arrived | Fails; `streamTerminated: false` on the record |
| Buffer holds an unterminated line at end of stream | Discarded                                 | Fails, quoting the fragment                    |
| A `data:` payload is not valid JSON                | `catch { continue }`                      | Fails, quoting the payload and the parse error |
| A line is neither blank nor `data:`                | Skipped                                   | Fails, quoting the line                        |

Every one of them preserves what did arrive. A failed run still reports
the prose, the tool calls and the events it saw; the point is that the
run is marked failed, not that the evidence is thrown away.

An incomplete round also stops the auto-respond loop for that turn.
Continuing would build the next request out of a message array we already
know is partial.

## Evidence covers every round, not the last one

A turn can make several round-trips: the model calls an interactive
client tool, the harness auto-responds, the model continues. Assertions
used to read only the final assistant message, so a forbidden tool called
in round one vanished behind clean prose in round three and the scenario
passed.

`assistantText` and `toolCalls` are now aggregated across every assistant
message the turn produced, in order.

## Telemetry failure is not a gameplay outcome

The Langfuse trace fetch is enrichment. It runs after the turn is saved,
and it can fail for reasons that have nothing to do with the game — an
unreachable collector, an expired key. A failure is recorded as
`traceError` on the turn record and never counted as a turn error, so a
completed turn does not look failed because telemetry was down, and a
failed turn does not look fine because the trace arrived.

## Still open

The CLI evaluates `/api/chat`. Normal play goes through
`POST /api/sessions/:id/frame/turn`, and #706 added real executor
fixtures but not a scenario entrypoint. A frame-path evaluator with
normalized frame/state/history/event goldens is the remaining half of
**#708**. So are deterministic seeded-run isolation and rejecting
zero-work engine stress, which are **#709**.

## Tests

`apps/web/src/__tests__/chat-harness.test.ts` — offline, no credentials
and no provider calls. Covers chunk boundaries falling inside a JSON
payload, a missing terminal marker, a stream stopping mid-line, malformed
JSON among good events, a tool called in an early round followed by clean
final prose, and a telemetry failure after the turn was saved.
