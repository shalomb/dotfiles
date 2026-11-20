Feature: Arrival is proven by replay, not by the agent's trailers
  As the Human Partner
  I want every claimed key result re-run at its own commits in a clean environment
  So that "arrived" means the record was checked, not believed (principles P1, P2, P3)

  Rule: A served key result replays red at base and green at head

    Scenario: A hop commit that replays cleanly passes
      Given a commit with "Serves: KR-1.1" and "Check-Base: red (exit 1) @ <base>"
      When arrival replays it
      Then its check fails at the base commit
      And its check passes at the commit

    Scenario: A trailer that says green is not believed
      Given a commit whose trailer says "Check-Head: green (exit 0)"
      And its check fails when re-run at that commit
      When arrival replays it
      Then the verdict is "red-at-head"
      And arrival is not claimed

  Rule: One run's environment never decides another's

    Scenario: Litter from the base run does not turn the head run red
      Given the check at the base commit leaves a directory in its temp dir
      When arrival replays the base run and then the head run
      Then each run had its own temp dir
      And the head run passes

    Scenario: A check that disagrees with itself is flaky, not passed
      Given a check that passes on one run and fails on another at the same commit
      When arrival replays it three times
      Then the verdict is "flaky"

  Rule: Missing evidence is visible

    Scenario: A key result with no served commit blocks arrival
      Given every key-result check is green
      And one key result has no commit with a "Serves:" trailer for it
      When the satnav reports arrival
      Then arrival names that key result as unproven
