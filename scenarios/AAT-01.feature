Feature: Advanced Acceptance Test 01 — Reactive Messaging

  Background:
    Given Ali sends 100 unique text messages in one run
    And 60 go directly to Ayşe and 40 to a group with Ayşe and Cem
    And each message has a stable ID and a consecutive position in its chat
    And the sender's own display is excluded

  Scenario: A live reply overtakes the missed messages
    Given Ayşe has seen direct messages 1 through 40
    And she missed 41 and 42 while offline
    When she reconnects and receives direct message 43
    Then her direct chat still ends at 40
    When group message 1 arrives
    Then both readers see it immediately
    When history supplies direct message 41
    Then Ayşe sees 41 and keeps 43 waiting
    When history supplies direct message 42
    Then Ayşe sees 42 immediately followed by 43
    When history repeats 43
    Then neither display changes
    When all remaining messages arrive in chat order
    Then Ayşe has seen each of the 100 messages once in its chat order
    And Cem has seen only the 40 group messages once in group order

  Scenario: Replace a connection without losing the reader's place
    Given a reader has seen a message and another is waiting for a missing predecessor
    When a replacement connection arrives
    Then close both previous inputs
    And keep remembered IDs and waiting messages for that reader
    When the reader closes the inbox
    Then release its inputs silently and discard pending work

  Scenario: Confirm storage, delivery and reading separately
    When the server acknowledges saving a message
    Then show it as stored
    When a push notification is sent
    Then keep the stored status
    When a recipient acknowledges delivery
    Then mark that message delivered for that recipient
    When that recipient reads the message
    Then mark it read for that recipient
    And other messages and recipients retain their own status
    When a late delivery acknowledgement arrives
    Then the read status remains unchanged

  Scenario: Silence after the last heartbeat
    Given the silence interval is 5 milliseconds in this simulation
    When the phone sends a heartbeat
    Then show the reader online and restart the deadline
    When the full silence interval elapses
    Then show the reader offline with last seen set to the last heartbeat time
    When a new heartbeat arrives
    Then show the reader online again
