import { displayInOrder, receiveOnce } from "./dist/messaging.js"
import { replay, verifyScreens } from "./test/verify-messaging.mjs"

const first = replay(receiveOnce)
const ordered = replay(displayInOrder)
verifyScreens(ordered)

const at = (screen, time) => screen.filter(([t]) => t === time)
  .map(([, m]) => m.id).join(", ") || "—"

console.log("AAT-01 · 100 unique messages per run · virtual clock")
console.table([50, 51, 52, 53, 54].map(ms => ({
  ms,
  "Ayşe · first arrival": at(first["Ayşe"], ms),
  "Ayşe · chat order": at(ordered["Ayşe"], ms),
  "Cem · chat order": at(ordered["Cem"], ms)
})))
console.log("Visible messages for Ayşe", ordered["Ayşe"].length, "· Cem", ordered["Cem"].length)
for (const [time, message] of ordered["Ayşe"].filter(([, m]) => ["D41", "D42", "D43"].includes(m.id))) {
  console.log(time + " ms", message.id, message.text)
}
