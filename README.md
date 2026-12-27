# Advanced Acceptance Test 01 — Reactive Messaging

[Free-form input](scenarios/intention.txt) · [Reactive BDD](scenarios/AAT-01.feature) · [TypeScript contracts](src/contracts.ts) · [Reference](src/messaging.ts) · [Tests](test/messaging.test.mjs)

**Can all 100 messages arrive exactly once and the conversation still be wrong?** Ayşe reconnects and receives “Take the second one.” The two train options are still on their way.

This WhatsApp-style exercise is the first advanced case for the [RxJS Construction Engine](https://github.com/hansschenker/rxjs-cse/blob/main/acceptance/AAT-01.md). It provides a hand-written RxJS 7.8.2 reference and a separate verifier. **Automated construction remains open.** The [acceptance plan](https://github.com/hansschenker/rxjs-cse-plan/blob/main/acceptance/AAT-01.md) describes what a generated workflow must demonstrate.

## Interactive simulation

[Open the WhatsApp simulation on Netxpert](https://netxpert.ch/rxjs-whatsapp/)

The browser opens at 52 ms, one step before the missing message returns. Choose **Arrival order** to reveal the premature reply. Switch back to **Chat order** and step forward. Select **Scenario guide → Play all 100 messages** to run from zero. Use the event log to revisit a moment, or change to the group chat to compare Ayşe’s and Cem’s receipts.

The [browser recording](src/simulation.ts) runs the same RxJS functions on a virtual clock. Four [replay checks](test/simulation.test.mjs) compare its outputs with the acceptance fixture. The screen uses [illustrative captions](src/captions.ts) for the numbered messages. D41–D43 keep the original train conversation. Playback slows during recovery without changing any event time.

After installing dependencies, run `npm run build:site` and open `dist/site/index.html`. The generated page includes its own scripts, styles, artwork and font. It also works offline. The [browser smoke test](test/browser.mjs) runs with Google Chrome on the CI runner.

## Run it

Use Node.js 22 or later in this repository.

```sh
npm ci
npm test
npm run demo
```

The demo compares two displays on the same virtual clock. No phone, account or network connection is used during the run.

## One hundred original messages

Ali sends 60 direct messages to Ayşe and 40 group messages to Ayşe and Cem. The adapter holds one record per original. Each reader has a separate inbox. Ali’s own display is excluded.

| Reader | Arrivals | Visible direct | Visible group | Visible total |
|---|---:|---:|---:|---:|
| Ayşe | 101 | 60 | 40 | 100 |
| Cem | 40 | 0 | 40 | 40 |

The limit is **100 unique messages per run**. Delivery copies, retries, acknowledgements, notifications and heartbeats add no messages to that count. The reference measures behavior on a virtual clock. Throughput and durable storage need separate evidence.

Ayşe sees D1 through D40, disconnects at 45 ms and misses D41 and D42 at 46 and 47 ms. She reconnects at 49 ms. D identifies a direct message and G a group message.

| Virtual time | Arrival | Show on first arrival | Show in chat order |
|---:|---|---|---|
| 50 ms | D43 · Take the second one. | D43 | Wait |
| 51 ms | G1 · the group continues | G1 | G1 for both readers |
| 52 ms | D41 · The 08:15 train goes via Basel. | D41 | D41 |
| 53 ms | D42 · The 08:30 goes straight to Zürich. | D42 | D42, then D43 |
| 54 ms | Another copy of D43 | No change | No change |

Both versions show exactly the same 100 distinct IDs to Ayşe. The [independent expectations](test/verify-messaging.mjs) reject the first version at her 41st display update. The verifier checks time, ID, chat, position and text through the final completion at 111 ms. It also checks which sources opened and closed.

## What the reference exercises

- A replacement connection closes both old inputs. Each reader retains remembered IDs and waiting messages until the inbox closes. The two chats advance independently. The test tries all six arrival orders of three messages with identical text.
- The server adapter supplies storage confirmations. A push leaves delivery unconfirmed. A device acknowledges delivery and a reader confirms reading. A late receipt cannot undo a read. Each group recipient has independent progress.
- Heartbeats at 38 and 40 ms postpone the deadline. At 45 ms Ayşe is offline and last seen at 40 ms. At 49 ms she returns. Five milliseconds is a test parameter.

The receipt and presence checks use separate controlled signal sequences. The adapters simulate routing, storage and history. Every ID keeps one position, positions start at 1 in each chat and every gap in the main run closes. The reference retains state in memory. A permanent gap or process restart requires an additional recovery rule.

## Test a generated candidate

Give the engine **one** input from [the scenarios](scenarios/) and the [bindings](src/contracts.ts) at a time. Keep the hand-written reference and expected displays out of construction. The feature file is a business specification. The Node tests exercise the compiled functions directly.

Compile each resulting TypeScript module against the `Messaging` contract. Set `AAT_CANDIDATE` to the path of the local JavaScript module exporting `displayInOrder`, `receiptFor` and `presence`. To try that route with the reference, run the following in Bash.

```sh
AAT_CANDIDATE=./dist/messaging.js npm test
```

Repeat with each generated module. Keep both original inputs, unresolved questions, answers, generated code and test output for review. A passing replay alone leaves interpretation, clarification and automatic generation to demonstrate.

## Sources

Hans Schenker proposed the 100-message exercise, developed with ChatGPT (OpenAI). The [Deep Dive book experiment](https://github.com/hansschenker/rxjs-deep-dive-book-gpt/blob/f314a22c204b707615256ea1bd66e6acacfd5eb2/chapters/message-order.md) supplies the original display trace. Hüseyin Babal’s system design interview discusses [receipts](https://www.youtube.com/watch?v=-Whkh6WJeTI&t=239s), [offline recovery](https://www.youtube.com/watch?v=-Whkh6WJeTI&t=286s), [presence](https://www.youtube.com/watch?v=-Whkh6WJeTI&t=315s), [ordering](https://www.youtube.com/watch?v=-Whkh6WJeTI&t=567s) and [group delivery](https://www.youtube.com/watch?v=-Whkh6WJeTI&t=583s). The interview proposes a design. Our messages, timings and display rules are teaching choices independent of WhatsApp’s production system.

> A message can arrive twice, appear once, and still appear too early. Reactive correctness requires the right values, in the right order, at the right time.
