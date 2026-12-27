import assert from "node:assert/strict"
import test from "node:test"
import { makeSimulation } from "../dist/simulation.js"
import { receiveOnce } from "../dist/messaging.js"
import { replay, verifyScreens } from "./verify-messaging.mjs"

const screen = events => events.map(({ at, source, ...message }) => [at, message])
const trace = makeSimulation()

test("Browser replay · both readers and the early display match the independent fixture", () => {
  verifyScreens({ "Ayşe": screen(trace.ayse), "Cem": screen(trace.cem) })
  assert.deepEqual(screen(trace.early), replay(receiveOnce)["Ayşe"])
  const focus = trace.ayse.filter(item => item.at >= 50 && item.at <= 54)
  assert.deepEqual(focus.map(m => [m.at, m.id, m.source]), [
    [51, "G1", "live"], [52, "D41", "history"],
    [53, "D42", "history"], [53, "D43", "live"]
  ])
})

test("Browser replay · 100 originals, two missed sends and three history arrivals", () => {
  const { originals, arrivals } = trace
  assert.equal(originals.length, 100)
  assert.equal(new Set(originals.map(m => m.id)).size, 100)
  assert.equal(arrivals.length, 101)
  const missed = originals.filter(m => m.at >= 45 && m.at < 49)
  assert.deepEqual(missed.map(m => [m.at, m.id]), [[46, "D41"], [47, "D42"]])
  assert.deepEqual(arrivals.filter(m => m.source === "live"), originals.filter(m => !missed.includes(m)))
  assert.deepEqual(arrivals.filter(m => m.source === "history").map(m => [m.at, m.id]), [
    [52, "D41"], [53, "D42"], [54, "D43"]
  ])
})

test("Browser replay · receipts, heartbeat, expiry and restoration follow the probe clocks", () => {
  const progress = (saved, delivered, read) => [
    { at: saved, status: "stored" }, { at: delivered, status: "delivered" }, { at: read, status: "read" }
  ]
  assert.deepEqual(trace.receipts, {
    direct: progress(46, 52, 56),
    groupAyse: progress(51, 54, 56),
    groupCem: progress(51, 52, 55)
  })
  assert.deepEqual(trace.presence, [
    { at: 38, online: true }, { at: 45, online: false, lastSeen: 40 }, { at: 49, online: true }
  ])
})

test("Browser replay · reruns are independent and JSON round-trippable", () => {
  const again = makeSimulation()
  assert.notEqual(again.ayse, trace.ayse)
  assert.deepEqual(JSON.parse(JSON.stringify(again)), trace)
})
