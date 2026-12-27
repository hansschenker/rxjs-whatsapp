// Record the real workflows on one virtual clock. The browser can then seek in
// either direction without reconnecting a reader or replaying an effect.
import { EMPTY, Subject, filter, of, share, tap } from "rxjs"
import { TestScheduler } from "rxjs/testing"
import type { Chat, Connection, Message, Presence, Receipt, Signal } from "./contracts.js"
import { displayInOrder, presence, receiptFor, receiveOnce } from "./messaging.js"

export type Timed = Message & { at: number, source: "live" | "history" }
export type Status = { at: number, status: Receipt }
export type Simulation = {
  originals: Timed[]
  arrivals: Timed[]
  ayse: Timed[]
  cem: Timed[]
  early: Timed[]
  receipts: { direct: Status[], groupAyse: Status[], groupCem: Status[] }
  presence: (Presence & { at: number })[]
}

const texts: Record<string, string> = {
  D41: "The 08:15 train goes via Basel.",
  D42: "The 08:30 goes straight to Zürich.",
  D43: "Take the second one."
}

const message = (chat: Chat, position: number): Message => {
  const id = (chat === "direct" ? "D" : "G") + position
  return { id, chat, position, text: texts[id] ?? "Message " + id }
}

export const makeSimulation = (): Simulation => {
  const trace: Simulation = {
    originals: [], arrivals: [], ayse: [], cem: [], early: [],
    receipts: { direct: [], groupAyse: [], groupCem: [] }, presence: []
  }
  const clock = new TestScheduler(() => {})
  clock.run(({ hot, cold }) => {
    const live$ = new Subject<Message>()
    // A replay is a separate copy with the same ID. D43 can reach the phone
    // twice, and the copy released from the waiting list is still the live one.
    const copies = { a: message("direct", 41), b: message("direct", 42), c: message("direct", 43) }
    const history = new Set(Object.values(copies))
    const record = (target: Timed[]) => (item: Message) => {
      target.push({ ...item, at: clock.now(), source: history.has(item) ? "history" : "live" })
    }
    const sent = record(trace.originals)
    const send = (at: number, chat: Chat, position: number) => clock.schedule(() => {
      const item = message(chat, position)
      sent(item)
      live$.next(item)
    }, at)
    for (let n = 1; n <= 40; n++) send(n, "direct", n)
    send(46, "direct", 41)
    send(47, "direct", 42)
    send(50, "direct", 43)
    send(51, "group", 1)
    for (let n = 44; n <= 60; n++) send(n + 11, "direct", n)
    for (let n = 2; n <= 40; n++) send(n + 70, "group", n)
    clock.schedule(() => live$.complete(), 111)

    // Both display policies see one physical arrival, counted before sharing.
    const arrival = record(trace.arrivals)
    const phone$ = live$.pipe(tap(arrival), share())
    const history$ = cold("---abc|", copies).pipe(tap(arrival), share())
    const connections$ = hot<Connection | null>("a 44ms x 3ms b|", {
      a: { live$: phone$, history$: EMPTY },
      x: null,
      b: { live$: phone$, history$ }
    })
    displayInOrder(connections$).subscribe(record(trace.ayse))
    receiveOnce(connections$).subscribe(record(trace.early))
    const group$ = live$.pipe(filter(item => item.chat === "group"))
    displayInOrder(of({ live$: group$, history$: EMPTY })).subscribe(record(trace.cem))

    // The receipt probes use the same independent signal histories as AAT-01.
    const statusFor = (target: Status[]) => (status: Receipt) => {
      target.push({ at: clock.now(), status })
    }
    const direct$ = hot<Signal>("46ms sp----d---rl|", {
      s: { id: "D41", kind: "stored" },
      p: { id: "D41", kind: "push", reader: "Ayşe" },
      d: { id: "D41", kind: "delivered", reader: "Ayşe" },
      r: { id: "D41", kind: "read", reader: "Ayşe" },
      l: { id: "D41", kind: "delivered", reader: "Ayşe" }
    })
    const recipients$ = hot<Signal>("51ms saxbcd|", {
      s: { id: "G1", kind: "stored" },
      a: { id: "G1", kind: "delivered", reader: "Cem" },
      x: { id: "D41", kind: "read", reader: "Ayşe" },
      b: { id: "G1", kind: "delivered", reader: "Ayşe" },
      c: { id: "G1", kind: "read", reader: "Cem" },
      d: { id: "G1", kind: "read", reader: "Ayşe" }
    })
    receiptFor(direct$, "D41", "Ayşe").subscribe(statusFor(trace.receipts.direct))
    receiptFor(recipients$, "G1", "Ayşe").subscribe(statusFor(trace.receipts.groupAyse))
    receiptFor(recipients$, "G1", "Cem").subscribe(statusFor(trace.receipts.groupCem))

    const beats$ = hot("38ms a-b--------c", { a: 38, b: 40, c: 49 })
    const monitor = presence(beats$, 5).subscribe(state => {
      trace.presence.push({ ...state, at: clock.now() })
    })
    clock.schedule(() => monitor.unsubscribe(), 51)
  })
  return trace
}
