// AAT-01 uses only the public connection and message shapes. Keep this file
// and its expected screens out of the input to the Construction Engine.
import assert from "node:assert/strict"
import { EMPTY, Subject, defer, filter, finalize, of, tap } from "rxjs"
import { TestScheduler } from "rxjs/testing"

const range = (first, last) => Array.from({ length: last - first + 1 }, (_, i) => first + i)
const texts = {
  D41: "The 08:15 train goes via Basel.",
  D42: "The 08:30 goes straight to Zürich.",
  D43: "Take the second one."
}
const message = (chat, position) => {
  const id = (chat === "direct" ? "D" : "G") + position
  return Object.freeze({ chat, position, id, text: texts[id] ?? "Message " + id })
}

// Each original is stored once. Delivery, history and recipient copies reuse its ID.
const originals = [
  ...range(1, 60).map(n => message("direct", n)),
  ...range(1, 40).map(n => message("group", n))
]
const store = new Map(originals.map(m => [m.id, m]))

// The display contract specifies visible changes directly, without sorting arrivals
// or consulting the candidate. Equal times preserve the listed order.
const groupTail = range(2, 40).map(n => [70 + n, "G" + n])
const expected = {
  "Ayşe": [
    ...range(1, 40).map(n => [n, "D" + n]),
    [51, "G1"], [52, "D41"], [53, "D42"], [53, "D43"],
    ...range(44, 60).map(n => [n + 11, "D" + n]),
    ...groupTail
  ],
  "Cem": [[51, "G1"], ...groupTail]
}

export function replay(display) {
  const clock = new TestScheduler(assert.deepEqual)
  const screens = { "Ayşe": [], "Cem": [] }
  const connections = []
  const completed = []
  const received = { "Ayşe": 0, "Cem": 0 }
  const errors = []

  clock.run(({ cold, hot, expectSubscriptions }) => {
    const live$ = new Subject()
    const send = (at, id) => clock.schedule(() => live$.next(store.get(id)), at)
    for (const n of range(1, 40)) send(n, "D" + n)
    send(46, "D41")
    send(47, "D42")
    send(50, "D43")
    send(51, "G1")
    for (const n of range(44, 60)) send(n + 11, "D" + n)
    for (const n of range(2, 40)) send(70 + n, "G" + n)
    clock.schedule(() => live$.complete(), 111)

    const history$ = cold("---abc|", {
      a: { ...store.get("D41") }, b: { ...store.get("D42") }, c: { ...store.get("D43") }
    })
    const feed = reader => defer(() => {
      const interval = [reader, clock.now()]
      connections.push(interval)
      return live$.pipe(
        filter(m => reader === "Ayşe" || m.chat === "group"),
        tap(() => received[reader]++),
        finalize(() => interval.push(clock.now()))
      )
    })
    const ayse$ = feed("Ayşe")
    const links = {
      "Ayşe": hot("a 44ms x 3ms b|", {
        a: { live$: ayse$, history$: EMPTY },
        x: null,
        b: { live$: ayse$, history$: history$.pipe(tap(() => received["Ayşe"]++)) }
      }),
      "Cem": of({ live$: feed("Cem"), history$: EMPTY })
    }

    const starts = []
    const views = Object.entries(links).map(([reader, source]) => {
      const visible$ = display(defer(() => {
        starts.push([reader, clock.now()])
        return source
      }))
      return [reader, visible$]
    })
    assert.deepEqual(starts, [], "Construction must leave connections untouched")
    for (const [reader, visible$] of views) {
      visible$.subscribe({
        next: value => screens[reader].push([clock.now(), { ...value }]),
        complete: () => completed.push([reader, clock.now()]),
        error: error => errors.push(error)
      })
    }
    assert.deepEqual(starts, [["Ayşe", 0], ["Cem", 0]])
    expectSubscriptions(history$.subscriptions).toBe("49ms ^ 5ms !")
  })

  assert.deepEqual(errors, [])
  assert.equal(originals.length, 100)
  assert.equal(store.size, 100)
  assert.deepEqual(received, { "Ayşe": 101, "Cem": 40 })
  assert.deepEqual(connections, [["Cem", 0, 111], ["Ayşe", 0, 45], ["Ayşe", 49, 111]])
  assert.deepEqual(completed.sort(), [["Ayşe", 111], ["Cem", 111]])
  return screens
}

export function verifyScreens(screens) {
  for (const [reader, events] of Object.entries(expected)) {
    assert.equal(screens[reader].length, events.length, reader + " display count")
    events.forEach(([at, id], index) => {
      const [time, value] = screens[reader][index]
      assert.deepEqual([time, value], [at, store.get(id)],
        reader + " update " + (index + 1) + " expected " + id + " at " + at +
        " ms, saw " + value.id + " at " + time + " ms")
    })
  }
}
