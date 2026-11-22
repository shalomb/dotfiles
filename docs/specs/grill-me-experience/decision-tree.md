# Design tree: /grill-me round context and calmer Copilot

Goal: A round file shows the key context at the top, and Copilot gives short, fitting completions in it.
Stance: mid-execution (extension `grill-me-command.ts`, `_lib/grill.ts`, `_lib/grill.vim` and `nvim/lua/config/copilot.lua` are the foundation)

- [settled] ctx.top -- Top section shows goal, settled nodes, round purpose (about 10 lines).
    Reason: gives the user and Copilot the key facts. Round 1.
- [settled] ctx.source -- New optional `summary` field on `grill_round`; the agent writes it.
    Reason: small schema change, no tree parser. Round 1.
- [settled] cop.length -- Auto trigger stays on; `<C-l>` accepts one word in grill buffers.
    Reason: build a reply in small steps. Round 1.
- [settled] cop.scope -- `grill.vim` sets a buffer variable; `copilot.lua` reacts to it.
    Reason: clean split, other prose unchanged. Round 1.
- [settled] cop.steer -- Add a `#` style hint and one example reply near the top.
    Reason: cheap; the parser ignores `#` lines. Round 1.
- [settled] waf.cost-overhead-cap -- Summary is 12 lines at most; validateRound rejects longer text. Round 2.
- [settled] waf.partial-salvage -- A missing summary or Copilot hook degrades; the round still opens. Round 2.
- [settled] waf.cold-start -- grill.vim only sets a buffer variable; copilot.lua does the work; plain vim is safe. Round 2.
- [settled] waf.falsifiable-hypotheses -- Spikes H1-H3 run before build. Round 2.
- Glossary: [GLOSSARY.md](GLOSSARY.md)
