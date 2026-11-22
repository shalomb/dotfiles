# GRILL ROUND 3 -- topic: final review: grill-me context and calm Copilot
# STANCE: mid-execution. The current code and accepted ADRs are the foundation.
#
# KEYS:  ]q / [q  next / previous section
#        <Space>  select the option on this line
#        >>       write a reply under this line
#        :wq      send       :q!  quit without changes, then choose
#
# The recommended option is selected. Change it only if you disagree.
# Write a reply only where you disagree or know more.

## Q1 [final.next] -- Approve the handoff?

CONTEXT:
  Draft spec: docs/specs/grill-me-experience/spec.md. Tree:
  decision-tree.md. Glossary: GLOSSARY.md.
  No ADR: each decision is easy to reverse. No C4 or .feature yet.

OPTIONS:
  [x] A. Approve; add spike and build tickets  (RECOMMENDED)
         H1-H3 spikes first, then 3 build slices in the backlog.
  [ ] B. Approve; stop at the spec
         No tickets. You build it later.
  [ ] C. Reply with >> and change the spec
         Another review pass.

## REVIEW

  DESIGN TREE (all settled)
    ctx.top        summary: goal, settled nodes, purpose
    ctx.source     new optional `summary` field, agent writes it
    cop.length     auto on, C-l accepts one word
    cop.scope      grill.vim sets var, copilot.lua reacts
    cop.steer      # style hint + example reply
    waf.cost       summary <= 12 lines, validated
    waf.salvage    degrade, round still opens
    waf.cold-start grill.vim sets var only
    waf.hypotheses spikes H1-H3 before build

  ARTEFACTS (docs/specs/grill-me-experience/)
    spec.md  decision-tree.md  GLOSSARY.md  rounds/

  SPIKES: H1 M-l reaches vim in popup; H2 word accept halves
  deleted text; H3 summary <= 12 lines.
