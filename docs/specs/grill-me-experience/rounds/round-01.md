# GRILL ROUND 1 -- topic: better context and calmer Copilot in /grill-me rounds
# STANCE: mid-execution. The current code and accepted ADRs are the foundation.
#
# KEYS:  ]q / [q  next / previous section
#        <Space>  select the option on this line
#        >>       write a reply under this line
#        :wq      send       :q!  quit without changes, then choose
#
# The recommended option is selected. Change it only if you disagree.
# Write a reply only where you disagree or know more.

## Q1 [ctx.top] -- What must the top-level section of a round file show?

CONTEXT:
  Today the file starts with STANCE and KEYS. It has no goal, no settled
  nodes, no purpose of the round.
  Copilot reads only the vim buffer. Text at the top is also context for
  Copilot.

OPTIONS:
  [x] A. Goal, settled nodes, round purpose  (RECOMMENDED)
         About 10 lines. Gives the user and Copilot the key facts.
  [ ] B. Goal and round purpose only
         Shortest. You lose the settled decisions.
  [ ] C. Full tree outline with states
         Most context. Long file; you scroll before Q1.

## Q2 [ctx.source] -- Who writes the top-level section?

CONTEXT:
  grill_round takes fixed fields today: topic, stance, questions, terms,
  review.
  A new optional field `summary` keeps the tool simple. The agent fills
  it each round.

OPTIONS:
  [x] A. New optional `summary` field  (RECOMMENDED)
         Agent writes it. Small change to the tool schema and renderer.
  [ ] B. Extension builds it from decision-tree.md
         Always exact. Needs a parser and a fixed tree path.

## Q3 [cop.length] -- How must Copilot behave in a round buffer?

CONTEXT:
  Your config has accept_word (M-l) and accept_line (M-j). Auto trigger
  is on, and it suggests multi-line text.
  You accept the full text with C-l and then delete the part you do not
  want.
  In a tmux popup, Meta keys may not reach vim. This needs a check.

OPTIONS:
  [x] A. Auto on, C-l accepts one word  (RECOMMENDED)
         Only in grill buffers. Suggestions stay visible. You build a
         reply in small steps.
  [ ] B. Auto off, manual trigger
         Quiet. You press a key to ask. Fewer wrong suggestions.
  [ ] C. Auto on, C-l accepts one line
         Less chatty than full. A line can still be wrong in the second
         half.
  [ ] D. No change in grill buffers
         Keep the current behaviour. Only fix context.

## Q4 [cop.scope] -- Where must the Copilot tweak live?

CONTEXT:
  Round files open with `vim -S _lib/grill.vim`. The script is
  buffer-local on purpose.
  The nvim config is in the dotfiles repo: lua/config/copilot.lua.

OPTIONS:
  [ ] A. In grill.vim, grill buffers only
         Works with any nvim config. Other prose files keep current
         behaviour.
  [ ] B. In nvim copilot.lua, all markdown
         Same calm everywhere. Changes your other writing.
  [x] C. Both: nvim reads a buffer variable  (RECOMMENDED)
         grill.vim sets a flag; copilot.lua reacts. Two files, clean
         split.

## Q5 [cop.steer] -- Must the file steer Copilot toward short replies?

CONTEXT:
  Copilot continues the text it sees. The `# Write a reply...` header
  lines are part of its prompt.
  A short example reply line near the top pushes completions toward
  short, terse fragments.

OPTIONS:
  [x] A. Yes: add a terse style hint and one example  (RECOMMENDED)
         Cheap. Not guaranteed. The hint is a # line, so the parser
         ignores it.
  [ ] B. No: control it with keys only
         No extra lines. Relies on word-level accept.
