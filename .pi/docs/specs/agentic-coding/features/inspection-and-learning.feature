Feature: Self-grading under independent inspection, with lessons that change behaviour
  As the Human Partner
  I want the agent's own grades checked by something that can run the code, and its lessons put to use
  So that the loop improves toward my outcome rather than toward its own checks (principles P4 to P9)

  Rule: The inspector executes and judges before it reads the claims

    Scenario: A review that could not run anything is not a verdict
      Given the Verifier has no shell
      When it reviews a Builder commit
      Then its report says "NOT VERIFIED"
      And the gate does not count it as approval

  Rule: A check that cannot fail is not a sensor

    Scenario: Removing the feature turns its key-result check red
      Given a green key result and the commit that served it
      When the feature's code is removed in a scratch worktree
      Then the key-result check fails

    Scenario: A goal locked on unit tests alone is warned about
      Given every command of the draft Done-check is a unit-test run
      When the Human Partner runs "/goal lock"
      Then the question warns that no check observes the outcome from outside

  Rule: Lessons are used, and their use is measured

    Scenario: A hop names the lesson it used
      Given an earlier hop recorded a typed lesson
      When a later hop commits
      Then its trailers name the lesson it used, or say none applied

    Scenario: A loop that is not improving says so at the stop
      Given reject rate and hops per key result did not fall across a leg
      When the car stops
      Then the stop report says the loop is not learning

  Rule: Only the human changes the destination

    Scenario: New key results are proposed, not written
      Given the car has arrived
      When the agent drafts new key results
      Then they are written to a side file
      And the end-state file and its approval hash are unchanged
