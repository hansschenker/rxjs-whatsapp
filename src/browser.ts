import {
  EMPTY, Subject, distinctUntilChanged, filter, fromEvent, map,
  merge, scan, shareReplay, startWith, switchMap, timer
} from "rxjs"
import { makeSimulation, type Timed, type Status } from "./simulation.js"
import { captions } from "./captions.js"
import type { Chat } from "./contracts.js"

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const escape = (s: string) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
const icon = (name: string, style = "") =>
  `<svg class="${style}" aria-hidden="true"><use href="#${name}"/></svg>`
const text = (id: string, value: number | string) => { byId(id).textContent = String(value) }
const fill = (id: string, html: string) => {
  const node = byId(id)
  if (node.innerHTML !== html) node.innerHTML = html
}
const trace = makeSimulation()
const end = 111
const marks: [number, string][] = [
  [45, "Offline"], [49, "Reconnect"], [50, "D43 arrives"], [51, "Group G1"],
  [52, "D41 returns"], [53, "Gap closes"], [54, "Duplicate"], [111, "Finish"]
]
fill("keys", marks.map(([at, label]) =>
  `<button data-jump="${at}"><span>${at} ms</span>${label}</button>`).join(""))

type State = {
  at: number
  playing: boolean
  speed: number
  chat: Chat
  cem: boolean
  early: boolean
}
const initial: State = { at: 52, playing: false, speed: 1, chat: "direct", cem: false, early: false }
type Update = (s: State) => State
const seek = (time: number, run = false, focus = false): Update => s => {
  const at = Math.max(0, Math.min(end, time))
  const chat = focus || (s.at >= 72) !== (at >= 72) || (s.at === 51 && at === 52) ?
    at >= 72 || at === 51 ? "group" : "direct" : s.chat
  return { ...s, at, chat, playing: run && at < end }
}
const toggle: Update = s => s.at === end ? seek(0, true, true)(s) : { ...s, playing: !s.playing }
const pause: Update = s => s.playing ? { ...s, playing: false } : s
const step = (n: number): Update => s => seek(s.at + n)(s)
const reader = (s: State) => s.chat === "group" && s.cem ? "Cem" : "Ayşe"
const screen = (s: State) => s.early ? trace.early : trace.ayse
const upTo = (at: number) => (m: { at: number }) => m.at <= at
const statusAt = (track: Status[], at: number) => track.filter(upTo(at)).at(-1)?.status
const disconnected = (at: number) => trace.presence.filter(upTo(at)).at(-1)?.online === false
const activeGap = (s: State) => !s.early && s.at >= 50 && s.at < 53
const wrong = (s: State) => s.early && s.at >= 50
const latest = (s: State) => screen(s).filter(upTo(s.at))

// All message positions, arrival times and display times come from the RxJS run.
// The short captions make it possible to read the conversation while it plays.
function bubble(item: Timed, outgoing: boolean, s: State) {
  const { id, at, text: value } = item
  const receipt = id === "D41" ? statusAt(trace.receipts.direct, s.at) :
    id === "G1" ? statusAt(s.cem ? trace.receipts.groupCem : trace.receipts.groupAyse, s.at) : undefined
  const tick = receipt === "read" ? icon("checks", "blue") :
    receipt === "delivered" ? icon("checks") : receipt === "stored" ? icon("check") : ""
  const highlight = !outgoing && wrong(s) && id === "D43" ? "error" : at === s.at ? "recent" : ""
  return `<div class="bubble ${highlight}" data-id="${id}"><span class="msgid">${id}</span>${escape(captions[id] ?? value)}<span class="meta">${at} ms${outgoing ? tick : ""}</span></div>`
}
const rendered = new Map<string, string>()
function showList(id: string, html: string, force = false) {
  const node = byId(id)
  if (rendered.get(id) !== html) {
    rendered.set(id, html)
    node.innerHTML = html
    force = true
  }
  if (force) node.scrollTop = node.scrollHeight
}
function showChat(s: State, outgoing: boolean, items: Timed[]) {
  const el = outgoing ? "outgoing" : "incoming"
  let content = ""
  for (const m of items) {
    if (!outgoing && s.chat === "direct" && m.id === (s.early ? "D43" : "D41")) {
      content += '<div class="notice">' + icon("signal") + 'Reconnected · 49 ms</div>'
    }
    content += bubble(m, outgoing, s)
  }
  if (!outgoing && s.chat === "direct" && disconnected(s.at)) {
    content += '<div class="notice">' + icon("offline") + 'Offline · 45 ms</div>'
  }
  if (!content) content = '<div class="empty">' + (s.chat === "group" ?
    'The first group message arrives at 51 ms.' : 'Press Play to follow the conversation.') + '</div>'
  showList(el, '<div class="stream">' + content + '</div>')
}
function foot(id: string, style: string, glyph: string, message: string) {
  byId(id).className = "foot " + style
  fill(id, icon(glyph) + message)
}
function showPhones(s: State) {
  const name = reader(s)
  const direct = s.chat === "direct"
  const here = (m: Timed) => m.at <= s.at && m.chat === s.chat
  const sent = trace.originals.filter(here)
  const visible = (name === "Cem" ? trace.cem : screen(s)).filter(here)
  text("sent", sent.length)
  text("seen", visible.length)
  text("personB", name)
  const online = name === "Cem" || !disconnected(s.at)
  fill("connection", online ? '<i class="dot"></i>Online' : '<i class="dot off"></i>Offline · Last seen 40 ms')
  byId("portrait").setAttribute("href", name === "Cem" ? "#cem" : "#ayse")
  byId("switchReader").hidden = direct
  if (!direct) {
    const other = s.cem ? "Ayşe" : "Cem"
    text("switchReader", "View " + other)
    byId("switchReader").title = "View the group as " + other
  }
  showChat(s, true, sent)
  showChat(s, false, visible)
  const probe = direct ? "D41" : "G1"
  const status = statusAt(direct ? trace.receipts.direct : s.cem ? trace.receipts.groupCem : trace.receipts.groupAyse, s.at)
  if (status) {
    const detail = status === "read" ? "Read by " + name : status === "stored" ? "Stored on server" : "Delivered to " + name
    foot("outNote", status === "read" ? "good" : "", status === "stored" ? "check" : "checks", probe + " · " + detail)
  } else {
    foot("outNote", "", "send", direct ? "Direct messages to Ayşe" : "Group with Ayşe and Cem")
  }
  if (!direct) foot("inNote", "good", "group", visible.length + " of 40 group messages")
  else if (!online) foot("inNote", "danger", "offline", "Waiting for a connection")
  else if (wrong(s)) foot("inNote", "danger", "info", "D43 was shown before D41 and D42")
  else if (activeGap(s)) foot("inNote", "waiting", "clock", "D43 waiting for " + (s.at === 52 ? "D42" : "D41 and D42"))
  else if (s.at === 49) foot("inNote", "waiting", "history", "Recovering missed messages")
  else if (s.at === 54) foot("inNote", "good", "check", "Duplicate D43 ignored")
  else foot("inNote", "good", "checks", visible.length + " of 60 direct messages in order")
}

type LogEntry = { at: number, title: string, glyph: string, tint: string, detail: string }
function logEntries(early: boolean) {
  const rows: LogEntry[] = []
  function add(at: number, title: string, glyph: string, tint: string, detail: string) {
    rows.push({ at, title, glyph, tint, detail })
  }
  add(0, "Readers connected", "signal", "", "Ayşe and Cem have separate inboxes.")
  for (const m of trace.originals) {
    if (m.at >= 45 && m.at <= 54) continue
    add(m.at, m.id + (m.chat === "direct" ? " shown to Ayşe" : " shown to both"), m.chat === "direct" ? "message" : "group", m.chat === "direct" ? "" : "purple", captions[m.id] ?? m.text)
  }
  add(40, "Last heartbeat", "pulse", "gray", "A new beat restarts the five millisecond deadline.")
  add(45, "Ayşe went offline", "offline", "red", "Five milliseconds of silence. Last seen at 40 ms.")
  add(46, "D41 stored", "check", "gray", "The server confirms storage while Ayşe is offline.")
  add(47, "D42 stored", "check", "gray", "A push for D41 does not confirm delivery.")
  add(49, "Ayşe reconnected", "signal", "", "Live messages and saved history now share the inbox.")
  add(50, early ? "D43 shown too early" : "D43 held back", "clock", early ? "red" : "amber", "D43 arrives live before the two train options.")
  add(51, "G1 shown to both", "group", "purple", "The group is independent of the direct chat.")
  add(52, "D41 recovered", "history", "blue", "Ayşe sees the first option. Her phone acknowledges D41.")
  add(53, early ? "D42 after D43" : "D42 and D43 shown", "checks", early ? "red" : "", early ? "The second option appears after the advice." : "D42 fills the gap and D43 can appear at the same instant.")
  add(54, "Duplicate D43 ignored", "reset", "gray", "History repeats D43. Its ID is already known.")
  add(55, "Cem read G1", "eye", "blue", "Group read receipts belong to each recipient.")
  add(56, "Ayşe read D41 and G1", "checks", "blue", "Each message has its own receipt history.")
  add(57, "Late receipt ignored", "history", "gray", "The delivery report for D41 cannot undo a read.")
  add(111, "Replay complete", "check", "", "100 original messages. Ayşe saw 100 and Cem saw 40.")
  return rows.sort((a, b) => a.at - b.at)
}
const histories = [logEntries(false), logEntries(true)] as const
function eventRow(e: LogEntry, at: number, full = false) {
  return `<button class="event${e.at === at ? " current" : ""}" data-jump="${e.at}" title="${escape(e.detail)}"><em class="${e.tint}">${icon(e.glyph)}</em><span>${e.title}${full ? "<small>" + escape(e.detail) + "</small>" : ""}</span><time>${e.at} ms</time></button>`
}
function showLog(s: State) {
  const log = histories[s.early ? 1 : 0].filter(upTo(s.at))
  showList("logItems", log.map(e => eventRow(e, s.at)).join(""))
  text("total", trace.originals.filter(upTo(s.at)).length + " / 100 sent")
  text("totals", "Ayşe " + latest(s).length + "  ·  Cem " + trace.cem.filter(upTo(s.at)).length)
}
function explain(s: State): [string, string] {
  const at = s.at
  if (at === end) return [s.early ? "All 100 IDs match, but D43 appeared too early." : "100 messages, shown in the right order.",
    "Ayşe had 101 arrivals and saw 100 messages. Cem saw all 40 group messages. The replay of D43 added nothing."]
  if (at < 40) return ["One sender, two conversations", "Ali sends 60 direct messages to Ayşe and 40 to the group. At 45 ms, Ayşe loses her connection."]
  if (at < 45) return ["The heartbeat stops", "The last heartbeat was at 40 ms. Five milliseconds of silence will mark Ayşe offline."]
  if (at < 49) return ["Ayşe is offline", "The server saves D41 and D42. Sending a push notification does not confirm that Ayşe received either message."]
  if (at < 50) return ["Two inputs are active again", "New messages can arrive while Ayşe’s phone is still fetching the ones she missed."]
  if (wrong(s)) return ["The reply came before the train options", "Arrival order shows D43 at 50 ms. Try chat order to see how it waits for D41 and D42 without delaying the group."]
  if (at === 51) return ["The group chat keeps moving", "G1 appears for Ayşe and Cem while D43 waits in the direct chat. Each chat remembers its own next position."]
  if (at <= 52) return ["Why is D43 waiting?", at === 52 ?
    "The first train option is back. D43 needs D42 before “Take the second one” makes sense. Step forward 1 ms." :
    "D43 arrived before the two train options. Chat order holds it until D41 and D42 are visible."]
  if (at === 53) return ["One arrival releases two messages", "As soon as D42 arrives, Ayşe sees D42 followed by D43. Both appear at 53 ms."]
  if (at === 54) return ["D43 arrived twice and appeared once", "The copy from history has the same message ID as the live copy. It produces no new bubble."]
  if (at <= 57) return ["Delivered and read are different events", "Watch the receipt for D41. After Ayşe reads it at 56 ms, a late delivery report cannot move it backwards."]
  if (at < 72) return ["The direct chat catches up", "Ayşe’s inbox kept its place across the disconnect. Group messages resume at 72 ms."]
  return ["One group message, two readers", "Ali sends each group message once. Both recipients see their own copy. Switch the recipient to check Cem’s inbox."]
}

const range = byId<HTMLInputElement>("time")
const dialog = byId<HTMLDialogElement>("details")
const buttons = [...document.querySelectorAll<HTMLButtonElement>("#keys button")]
function render(s: State) {
  const replay = s.at === end
  fill("toggle", icon(s.playing ? "pause" : replay ? "reset" : "play") + (s.playing ? "Pause" : replay ? "Replay" : "Play"))
  byId<HTMLButtonElement>("back").disabled = s.at === 0
  byId<HTMLButtonElement>("forward").disabled = replay
  range.value = String(s.at)
  range.setAttribute("aria-valuetext", s.at + " milliseconds")
  range.style.setProperty("--progress", s.at / end * 100 + "%")
  text("now", s.at)
  for (const [id, active] of Object.entries({ direct: s.chat === "direct", groupChat: s.chat === "group", ordered: !s.early, early: s.early })) {
    byId(id).setAttribute("aria-pressed", String(active))
  }
  buttons.forEach(b => b.setAttribute("aria-current", String(Number(b.dataset.jump) === s.at)))
  showPhones(s)
  showLog(s)
  const [headline, detail] = explain(s)
  text("story", headline)
  text("reason", detail)
}

function openHelp() {
  text("modalTitle", "Scenario guide")
  fill("content", `<p>Ali sends 60 direct messages to Ayşe and 40 to a group with Ayşe and Cem. This is a local RxJS replay. No phone or WhatsApp account is connected.</p>
    <button class="primary" data-jump="0" data-run="true">${icon("play")} Play all 100 messages</button>
    <h3>Watch the reconnect</h3>
    <p>The preview opens at 52 ms. Go back to <button class="inline" data-jump="50">50 ms</button> and compare chat order with arrival order. Both show every ID once. Only chat order waits for the two missing options. Step to 53 ms for the release and 54 ms for the duplicate.</p>
    <h3>How to read the screens</h3>
    <p>D identifies a direct message and G a group message. Times are virtual milliseconds. The chat bubbles use illustrative travel captions. The IDs, display times and D41–D43 text match the test. Scroll a chat for older messages or select any event to rewind.</p>
    <p>One tick means stored, two mean delivered and two blue ticks mean read. The test supplies receipt signals for D41 and G1 only. In the group, use the recipient switch to compare Ayşe with Cem.</p>
    <h3>Playback</h3>
    <p>Space plays or pauses. The left and right arrows step 1 ms. R resets. Playback slows around the reconnect and switches to the group at 72 ms. The virtual clock and the test results stay the same at every speed.</p>
    <p><a href="https://github.com/hansschenker/rxjs-whatsapp/blob/main/scenarios/AAT-01.feature" target="_blank" rel="noopener">Reactive BDD</a> · <a href="https://github.com/hansschenker/rxjs-whatsapp/blob/main/src/messaging.ts" target="_blank" rel="noopener">RxJS implementation</a></p>
    <p>Advanced Acceptance Test 01 by Hans Schenker and ChatGPT (OpenAI). This simulation runs the hand-written reference workflow.</p>`)
  dialog.showModal()
  dialog.scrollTop = 0
}
function openLog(s: State) {
  text("modalTitle", "Full event log")
  fill("content", '<p>Select an event to jump to its time. Times are in virtual milliseconds.</p>' +
    histories[s.early ? 1 : 0].map(e => eventRow(e, s.at, true)).join(""))
  dialog.showModal()
  const target = dialog.querySelector<HTMLElement>(".current") ??
    [...dialog.querySelectorAll<HTMLElement>(".event")].filter(el => Number(el.dataset.jump) <= s.at).at(-1)
  dialog.scrollTop = Math.max(0, (target?.offsetTop ?? 0) - dialog.clientHeight / 2)
}

// Playback moves a cursor through recorded events. Pausing, seeking or changing
// speed cancels the outstanding timer and leaves the recorded run unchanged.
const tick$ = new Subject<Update>()
const click = (id: string, change: Update) => fromEvent(byId(id), "click").pipe(map(() => change))
const typeable = (event: KeyboardEvent) => event.target instanceof HTMLSelectElement ||
  event.target instanceof HTMLInputElement || ((event.target instanceof HTMLButtonElement ||
  event.target instanceof HTMLAnchorElement) && event.code === "Space")
const controls$ = merge(
  click("toggle", toggle), click("restart", seek(0, false, true)), click("focus", seek(45, false, true)),
  click("back", step(-1)), click("forward", step(1)),
  click("ordered", s => ({ ...s, early: false })), click("early", s => ({ ...s, early: true })),
  click("direct", s => ({ ...s, chat: "direct" })), click("groupChat", s => ({ ...s, chat: "group" })),
  click("switchReader", s => ({ ...s, cem: !s.cem })),
  click("guide", s => { openHelp(); return pause(s) }),
  click("expandLog", s => { openLog(s); return pause(s) }),
  fromEvent(range, "input").pipe(map(() => seek(range.valueAsNumber))),
  fromEvent(byId("speed"), "change").pipe(map((): Update => s => ({ ...s, speed: Number(byId<HTMLSelectElement>("speed").value) }))),
  fromEvent(byId("jump"), "change").pipe(map(() => {
    const jump = byId<HTMLSelectElement>("jump")
    const action = seek(Number(jump.value), false, true)
    jump.selectedIndex = 0
    return action
  })),
  fromEvent<MouseEvent>(document, "click").pipe(
    map(e => (e.target as Element).closest<HTMLElement>("[data-jump]")),
    filter((element): element is HTMLElement => !!element),
    map(element => {
      if (dialog.open) dialog.close()
      return seek(Number(element.dataset.jump), !!element.dataset.run, true)
    })
  ),
  fromEvent<KeyboardEvent>(document, "keydown").pipe(
    filter(e => !dialog.open && !e.ctrlKey && !e.metaKey && !e.altKey && !typeable(e)),
    filter(e => ["Space", "ArrowRight", "ArrowLeft", "KeyR"].includes(e.code)),
    map(e => {
      e.preventDefault()
      return e.code === "Space" ? toggle : e.code === "KeyR" ? seek(0, false, true) : step(e.code === "ArrowLeft" ? -1 : 1)
    })
  ),
  fromEvent(document, "visibilitychange").pipe(filter(() => document.hidden), map(() => pause))
)
const state$ = merge(controls$, tick$).pipe(
  scan((state: State, change: Update) => change(state), initial),
  startWith(initial),
  shareReplay({ bufferSize: 1, refCount: true })
)
const view = state$.subscribe(render)
const clock = state$.pipe(
  distinctUntilChanged((a, b) => a.at === b.at && a.playing === b.playing && a.speed === b.speed),
  switchMap(s => s.playing ? timer((s.at >= 44 && s.at <= 56 ? 950 : 225) / s.speed) : EMPTY)
).subscribe(() => tick$.next(s => seek(s.at + 1, true)(s)))
byId("dismiss").onclick = () => dialog.close()
dialog.onclick = e => {
  if (e.target === dialog) {
    const box = dialog.getBoundingClientRect()
    if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom) dialog.close()
  }
}
window.addEventListener("pagehide", event => {
  if (event.persisted) tick$.next(pause)
  else { clock.unsubscribe(); view.unsubscribe(); tick$.complete() }
})
