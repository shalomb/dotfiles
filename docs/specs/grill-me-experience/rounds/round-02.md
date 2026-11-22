# GRILL ROUND 2 -- topic: stress-test: round summary and calm Copilot
# STANCE: mid-execution. The current code and accepted ADRs are the foundation.
#
# KEYS:  ]q / [q  next / previous section
#        <Space>  select the option on this line
#        >>       write a reply under this line
#        :wq      send       :q!  quit without changes, then choose
#
# The recommended option is selected. Change it only if you disagree.
# Write a reply only where you disagree or know more.

## Q1 [waf.cost-overhead-cap] -- How must the round summary stay cheap?

CONTEXT:
  The agent writes the summary each round. A long summary costs tokens
  and screen space.
  The delta ignores unchanged lines, so the summary does not grow the
  reply.

OPTIONS:
  [x] A. Hard cap: 12 lines, validated  (RECOMMENDED)
         validateRound rejects longer text. Agent must compress.
  [ ] B. Soft cap: advice in the tool text
         No code. Agents drift and the summary grows.

## Q2 [waf.partial-salvage] -- What happens if the summary or Copilot hook fails?

CONTEXT:
  A bad summary field or a missing nvim plugin must not block a round.
  The user must still answer questions.

OPTIONS:
  [x] A. Degrade: render without summary, vim runs  (RECOMMENDED)
         Round always opens. Missing context is not visible to the
         agent.
  [ ] B. Fail the round with an error
         Problem is loud. The user loses a round.

## Q3 [waf.cold-start] -- What if Copilot or plain vim is not the editor?

CONTEXT:
  PI_GRILL_VIM can point to any editor. Plain vim has no Copilot.
  The grill.vim buffer variable must do nothing there.

OPTIONS:
  [x] A. Guard: set variable only, no plugin calls  (RECOMMENDED)
         Safe everywhere. copilot.lua does the work.
  [ ] B. grill.vim calls Copilot directly
         One file. Breaks without the plugin.

## Q4 [waf.falsifiable-hypotheses] -- Which hypotheses must a spike test before we build?

CONTEXT:
  H1: M-l reaches vim inside the tmux popup. Pass: key accepts one word
  in 5 of 5 tries. Kill: use another key.
  H2: word-level accept cuts the characters you delete after accepting
  by half in 5 sample rounds. Kill: switch to manual trigger.
  H3: the summary stays at 12 lines or less in 5 of 5 sample rounds.
  Kill: move it to a fold.

OPTIONS:
  [x] A. Run H1-H3 as tracer spikes  (RECOMMENDED)
         Small cost. Proves keys and benefit first.
  [ ] B. Run H1 only
         Cheapest. H2 and H3 stay unproven.
  [ ] C. Skip spikes
         Fastest. Risk of a key that does not work.
