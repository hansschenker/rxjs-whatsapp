import test from "node:test"
import assert from "node:assert/strict"
import { resolve } from "node:path"
import { pathToFileURL } from "node:url"
import { EMPTY, of } from "rxjs"
import { TestScheduler } from "rxjs/testing"
import { receiveOnce } from "../dist/messaging.js"
import { replay, verifyScreens } from "./verify-messaging.mjs"

const candidate = process.env.AAT_CANDIDATE
const { displayInOrder, receiptFor, presence } = await import(
  candidate ? pathToFileURL(resolve(candidate)).href : "../dist/messaging.js"
)
const clock = () => new TestScheduler(assert.deepEqual)

test("AAT-01 · 100 originals, 101 arrivals for Ayşe, 100 visible to Ayşe and 40 to Cem", () => {
  verifyScreens(replay(displayInOrder))
})

test("AAT-01 · reject the wrong order even when all 100 IDs appear exactly once", () => {
  const screens = replay(receiveOnce)
  const ids = screens["Ayşe"].map(([, item]) => item.id)
  assert.equal(ids.length, 100)
  const expectedIds = (prefix, size) => Array.from({ length: size }, (_, i) => prefix + (i + 1))
  assert.deepEqual(new Set(ids), new Set([...expectedIds("D", 60), ...expectedIds("G", 40)]))
  assert.throws(() => verifyScreens(screens), /expected G1 at 51 ms, saw D43 at 50 ms/)
})

const messages = Object.fromEntries(["a", "b", "c", "d"].map((id, index) =>
  [id, { chat: "direct", position: index + 1, id, text: "Same text" }]
))

test("AAT-01 · replacing a link closes both inputs and preserves the gap", () => {
  clock().run(({ cold, expectObservable, expectSubscriptions }) => {
    const live$ = cold("-a-c--d", messages)
    const history$ = cold("-------b", messages)
    const replacement$ = cold("-a-b|", messages)
    const links$ = cold("x----y------|", {
      x: { live$, history$ },
      y: { live$: EMPTY, history$: replacement$ }
    })
    expectObservable(displayInOrder(links$)).toBe("-a------(bc)|", messages)
    expectSubscriptions(live$.subscriptions).toBe("^----!")
    expectSubscriptions(history$.subscriptions).toBe("^----!")
    expectSubscriptions(replacement$.subscriptions).toBe("-----^---!")
  })
})

test("AAT-01 · closing the reader cancels both inputs and discards pending work silently", () => {
  clock().run(({ cold, expectObservable, expectSubscriptions }) => {
    const live$ = cold("-c-----a", messages)
    const history$ = cold("------b", messages)
    const links$ = cold("x-------", { x: { live$, history$ } })
    expectObservable(displayInOrder(links$), "----!").toBe("")
    for (const source of [links$, live$, history$]) {
      expectSubscriptions(source.subscriptions).toBe("^---!")
    }
  })
})

for (const [arrivals, visible] of [
  ["a---b---c", "a---b---c"],
  ["a---c---b", "a-------(bc)"],
  ["b---a---c", "----(ab)c"],
  ["b---c---a", "--------(abc)"],
  ["c---a---b", "----a---(bc)"],
  ["c---b---a", "--------(abc)"]
]) {
  test("AAT-01 · earliest safe display for " + arrivals, () => {
    clock().run(({ cold, expectObservable }) => {
      const live$ = cold(arrivals, messages)
      expectObservable(displayInOrder(of({ live$, history$: EMPTY })), "-------------!")
        .toBe(visible, messages)
    })
  })
}

const states = { s: "stored", d: "delivered", r: "read" }
test("AAT-01 · stored ACK, offline notification, delivery, read and a late receipt", () => {
  clock().run(({ hot, expectObservable }) => {
    const signals$ = hot("46ms sp----d---rl|", {
      s: { id: "D41", kind: "stored" },
      p: { id: "D41", kind: "push", reader: "Ayşe" },
      d: { id: "D41", kind: "delivered", reader: "Ayşe" },
      r: { id: "D41", kind: "read", reader: "Ayşe" },
      l: { id: "D41", kind: "delivered", reader: "Ayşe" }
    })
    expectObservable(receiptFor(signals$, "D41", "Ayşe")).toBe("46ms s-----d---r-|", states)
  })
})

test("AAT-01 · group receipts advance independently for each recipient and message", () => {
  clock().run(({ hot, expectObservable }) => {
    const signals$ = hot("51ms saxbcd|", {
      s: { id: "G1", kind: "stored" },
      a: { id: "G1", kind: "delivered", reader: "Cem" },
      b: { id: "G1", kind: "delivered", reader: "Ayşe" },
      c: { id: "G1", kind: "read", reader: "Cem" },
      d: { id: "G1", kind: "read", reader: "Ayşe" },
      x: { id: "D41", kind: "read", reader: "Ayşe" }
    })
    expectObservable(receiptFor(signals$, "G1", "Cem")).toBe("51ms sd--r-|", states)
    expectObservable(receiptFor(signals$, "G1", "Ayşe")).toBe("51ms s--d-r|", states)
  })
})

test("AAT-01 · a heartbeat resets the deadline, last seen stays at the last beat", () => {
  clock().run(({ hot, expectObservable, expectSubscriptions }) => {
    const beats$ = hot("38ms a-b--------c", { a: 38, b: 40, c: 49 })
    expectObservable(presence(beats$, 5), "51ms !").toBe("38ms u------v---u", {
      u: { online: true }, v: { online: false, lastSeen: 40 }
    })
    expectSubscriptions(beats$.subscriptions).toBe("^ 50ms !")
  })
})
