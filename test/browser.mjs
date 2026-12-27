// Smoke-test the generated, self-contained page with the runner's Chrome.
// The temporary page includes assertions that exercise the actual UI controls.
import { execFileSync } from "node:child_process"
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import assert from "node:assert/strict"

async function exercise() {
  const el = id => document.getElementById(id)
  const click = id => el(id).click()
  const check = (predicate, label) => { if (!predicate) throw Error(label) }
  const inside = id => el(id).textContent
  const seek = at => {
    el("time").value = String(at)
    el("time").dispatchEvent(new Event("input"))
    check(inside("now") === String(at), "seek " + at)
  }
  const fits = () => check(document.documentElement.scrollWidth <= innerWidth, "horizontal overflow at " + innerWidth)
  await document.fonts.ready
  fits()
  check(inside("now") === "52" && inside("sent") === "43" && inside("seen") === "41", "initial view")
  check(!inside("incoming").includes("D43"), "D43 shown too early")
  click("forward")
  check(inside("incoming").endsWith("Take the second one.53 ms"), "D43 release")
  click("forward")
  check(inside("seen") === "43" && inside("inNote").includes("ignored"), "duplicate")
  click("back")
  click("back")
  click("early")
  check(inside("incoming").indexOf("D43") < inside("incoming").indexOf("D41"), "wrong policy")
  click("ordered")
  seek(45)
  check(inside("connection").includes("40 ms"), "last heartbeat")
  seek(49)
  check(inside("connection") === "Online", "reconnect")
  seek(51)
  click("groupChat")
  click("switchReader")
  check(inside("personB") === "Cem" && inside("seen") === "1", "group reader")
  fits()
  seek(111)
  check(inside("seen") === "40" && inside("totals").includes("Ayşe 100"), "final counts")
  click("direct")
  check(inside("seen") === "60", "final direct count")
  click("expandLog")
  check(el("details").open, "full log")
  document.querySelector('#content [data-jump="50"]').click()
  check(!el("details").open && inside("now") === "50", "jump")
  click("guide")
  check(el("details").open, "guide")
  click("dismiss")
  click("restart")
  check(inside("now") === "0", "reset")
  el("speed").value = "4"
  el("speed").dispatchEvent(new Event("change"))
  click("toggle")
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
  await wait(220)
  click("toggle")
  const paused = inside("now")
  check(Number(paused) > 0 && inside("toggle").includes("Play"), "play and pause")
  await wait(200)
  check(inside("now") === paused, "cancel timer")
  fits()
  document.body.dataset.check = "passed"
}
const dir = mkdtempSync(join(tmpdir(), "aat-01-"))
try {
  const html = readFileSync("dist/site/index.html", "utf8")
  const runner = "<script>(" + exercise.toString() + ")().catch(e => document.body.dataset.check = e.message)</script>"
  const path = join(dir, "check.html")
  writeFileSync(path, html.replace("</body>", () => runner + "</body>"))
  for (const size of ["1440,920", "390,844"]) {
    const result = execFileSync(process.env.CHROME || "google-chrome", [
      "--headless", "--disable-gpu", "--disable-background-networking",
      "--user-data-dir=" + join(dir, "profile-" + size), "--window-size=" + size,
      "--virtual-time-budget=3000", "--dump-dom", pathToFileURL(path).href
    ], { encoding: "utf8", timeout: 30000, maxBuffer: 4000000 })
    const status = result.match(/<body[^>]*data-check="([^"]+)"/)?.[1]
    assert.equal(status, "passed", size + " · " + (status ?? "browser checks did not finish"))
    console.log("Browser interactions passed at " + size)
  }
} finally {
  rmSync(dir, { recursive: true, force: true, maxRetries: 3 })
}
