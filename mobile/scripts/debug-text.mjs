// Debug: inspect text-to-svg getPath return shape and check icon pixel stats -> writes to debug-out.txt
import TextToSVG from "text-to-svg";
import sharp from "sharp";
import { writeFileSync } from "node:fs";

const lines = [];
const tts = TextToSVG.loadSync("C:/Windows/Fonts/arialbd.ttf");
const r = tts.getPath("LChat", { x: 0, y: 0, fontSize: 145, anchor: "top left" });
lines.push("typeof r: " + typeof r + " isArray: " + Array.isArray(r));
lines.push("r keys: " + Object.keys(r).slice(0, 30).join(","));
lines.push("r.path type: " + typeof r.path + " len: " + (r.path || "").length);
lines.push("r.width: " + r.width + " r.height: " + r.height);

const svg = tts.getSVG("LChat", { x: 0, y: 0, fontSize: 145, anchor: "top left", attributes: { fill: "white" } });
lines.push("getSVG head: " + svg.slice(0, 300));

for (const f of [
  "D:/LChat/mobile/icons-src/android-adaptive/ic_launcher_foreground.png",
  "D:/LChat/mobile/icons-src/ios-appicon/Icon-App-1024x1024@1x.png",
]) {
  const img = sharp(f);
  const meta = await img.metadata();
  const { channels } = await img.stats();
  const ch = channels[0];
  lines.push(f.split("/").pop() + " " + meta.width + "x" + meta.height + " alpha:" + meta.hasAlpha + " mean:" + ch.mean.toFixed(2) + " min:" + ch.min + " max:" + ch.max);
}
writeFileSync("D:/LChat/mobile/scripts/debug-out.txt", lines.join("\n"), "utf-8");
console.log("done");
