import { readFile, writeFile, mkdir } from "node:fs/promises"
import { build } from "esbuild"

const read = name => readFile(name, "utf8")
const [template, style, symbols, pattern, font, fontLicense, rxLicense] = await Promise.all([
  "web/index.html", "web/style.css", "web/art.svg", "web/pattern.svg",
  "web/inter.woff2.b64", "web/Inter-license.txt", "node_modules/rxjs/LICENSE.txt"
].map(read))
const { outputFiles: [script] } = await build({
  entryPoints: ["src/browser.ts"], bundle: true, write: false, platform: "browser",
  target: "es2022", minify: true, legalComments: "inline"
})
const css = style.replace("INTER_BASE64", () => font.replace(/\s/g, ""))
  .replace("PAPER_BASE64", () => Buffer.from(pattern).toString("base64"))
const html = template.replace("<!-- artwork -->", () => symbols)
  .replace("/* styles */", () => css)
  .replace("/* app */", () => script.text.replace(/<\/script/gi, "<\\/script"))
  .replace("<!-- licenses -->", () => "<!-- Inter\n" + fontLicense + "\nRxJS 7.8.2\n" + rxLicense + "\n-->")
await mkdir("dist/site", { recursive: true })
await writeFile("dist/site/index.html", html)
console.log("Self-contained browser replay built in dist/site/index.html")
