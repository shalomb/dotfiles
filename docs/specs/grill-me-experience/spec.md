---
status: approved
type: handoff-spec
topic: /grill-me round summary and calm Copilot
---
# Handoff: /grill-me context and calm Copilot

Status: draft, approved in round 3. Audience: the implementer of `grill-me-command.ts`, `_lib/grill.*`, `nvim/lua/config/copilot.lua`.

## At a glance
```
agent --summary--> grill_round --render--> round file
                                  |  top: ROUND SUMMARY (<=12 lines)
                                  |  # style hint + example reply
                                  v
                    vim -S grill.vim  --sets vim.b.grill_round=1-->
                    copilot.lua: auto on, <C-l> = accept word
```

## Hypotheses (spikes first)
| id | claim | pass | kill |
|----|-------|------|------|
| H1 | `<M-l>` reaches vim in the tmux popup | 5 of 5 | choose another key |
| H2 | word accept halves deleted characters | 2x less, 5 rounds | manual trigger |
| H3 | summary stays <= 12 lines | 5 of 5 | fold it |

## Contract
- `grill_round` MUST accept an optional `summary` (goal, settled nodes, round purpose).
- `validateRound` MUST reject a summary over 12 lines.
- The renderer MUST put the summary before Q1 and MUST work without it.
- The renderer SHOULD add a `#` style hint and one example reply.
- `grill.vim` MUST only set a buffer variable; it MUST NOT call Copilot.
- `copilot.lua` MUST, for a round buffer, keep auto trigger on and make `<C-l>` accept one word.
- Other buffers MUST keep current behaviour.

## Anti-goals
No Copilot calls from `grill.vim`. No change to other prose buffers. No tree parser in the extension.

## Open decisions
None. No ADR: every decision is cheap to reverse.

## Links
[Decision tree](decision-tree.md), [Glossary](GLOSSARY.md), [Rounds](rounds/)
