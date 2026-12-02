// Build LChat app icons: Android mipmaps + adaptive icon + iOS AppIcon set (v2, fixed text)
// Geometry derived from public/favicon.svg (64-unit viewBox) for identity consistency.
import TextToSVG from "text-to-svg";
import sharp from "sharp";
import { mkdirSync } from "node:fs";
import path from "node:path";

const ROOT = "D:/LChat/mobile";
const OUT = path.join(ROOT, "icons-src");
const FONT = "C:/Windows/Fonts/arialbd.ttf";
const tts = TextToSVG.loadSync(FONT);

// ---- "LChat" wordmark: vector path via getSVG (anchor top-left at 0,0), bbox = width x height ----
const FONT_SIZE = 145;
const ASC = 0.905; // Arial ascender
const textSvg = tts.getSVG("LChat", {
  x: 0, y: 0, fontSize: FONT_SIZE, anchor: "top left", attributes: { fill: "#fff" },
});
const mW = textSvg.match(/width="([\d.]+)"/);
const textWidth = parseFloat(mW[1]);
const textPathD = textSvg.replace(/^[\s\S]*?<path/, "<path").replace(/<\/svg>\s*$/, "").trim();
// place: baseline at 938 -> bbox top at 938 - ASC*fontSize; centered at x=512
const textBBoxTop = 938 - ASC * FONT_SIZE;

// ---- mark in "unit space": favicon geometry mapped to 1024 canvas (16x), bubble center (512,512) ----
// favicon.svg bubble path scaled by 16 (64-unit viewBox -> 1024 canvas), tokens space-separated
const bubblePath = "M816 470.4 c0 161.6 -137.6 288 -307.2 288 -35.2 0 -68.8 -4.8 -99.2 -14.4 L208 816 l54.4 -129.6 c-35.2 -49.6 -54.4 -110.4 -54.4 -177.6 0 -161.6 137.6 -288 304 -288 s304 126.4 304 281.6 Z";
const dots = `<circle cx="380.8" cy="464" r="38.4" fill="#0aa0e6"/><circle cx="512" cy="464" r="38.4" fill="#0aa0e6"/><circle cx="643.2" cy="464" r="38.4" fill="#0aa0e6"/>`;

const gradientDef = `<linearGradient id="g" x1="128" y1="64" x2="896" y2="960" gradientUnits="userSpaceOnUse">
  <stop stop-color="#2ac7ff"/><stop offset="1" stop-color="#0497df"/>
</linearGradient>`;

const markGroup = (transform) => `<g transform="${transform}">
  <path d="${bubblePath}" fill="#fff" opacity="0.96"/>
  ${dots}
  <g transform="translate(${(512 - textWidth / 2).toFixed(2)}, ${textBBoxTop.toFixed(2)})">${textPathD}</g>
</g>`;

const wrapSvg = (body) => `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">${body}</svg>`;

const fullIcon = wrapSvg(`<defs>${gradientDef}</defs>
<rect width="1024" height="1024" fill="url(#g)"/>
${markGroup("translate(512,512) scale(0.90) translate(-512,-512)")}`);

const adaptiveFg = wrapSvg(markGroup("translate(512,440) scale(0.52) translate(-512,-512)"));
const adaptiveBg = wrapSvg(`<defs>${gradientDef}</defs><rect width="1024" height="1024" fill="url(#g)"/>`);

const sizes = {
  "mipmap-mdpi": 48, "mipmap-hdpi": 72, "mipmap-xhdpi": 96,
  "mipmap-xxhdpi": 144, "mipmap-xxxhdpi": 192,
};

async function render(svg, file, size) {
  mkdirSync(path.dirname(file), { recursive: true });
  await sharp(Buffer.from(svg), { density: 300 }).resize(size, size).png().toFile(file);
}

for (const [dir, size] of Object.entries(sizes)) {
  await render(fullIcon, path.join(OUT, "android-legacy", dir, "ic_launcher.png"), size);
  await render(fullIcon, path.join(OUT, "android-legacy", dir, "ic_launcher_round.png"), size);
}
await render(adaptiveBg, path.join(OUT, "android-adaptive", "ic_launcher_background.png"), 432);
await render(adaptiveFg, path.join(OUT, "android-adaptive", "ic_launcher_foreground.png"), 432);

const iosSizes = [
  ["Icon-App-20x20@1x.png", 20], ["Icon-App-20x20@2x.png", 40], ["Icon-App-20x20@3x.png", 60],
  ["Icon-App-29x29@1x.png", 29], ["Icon-App-29x29@2x.png", 58], ["Icon-App-29x29@3x.png", 87],
  ["Icon-App-40x40@1x.png", 40], ["Icon-App-40x40@2x.png", 80], ["Icon-App-40x40@3x.png", 120],
  ["Icon-App-60x60@2x.png", 120], ["Icon-App-60x60@3x.png", 180],
  ["Icon-App-76x76@1x.png", 76], ["Icon-App-76x76@2x.png", 152],
  ["Icon-App-83.5x83.5@2x.png", 167],
  ["Icon-App-1024x1024@1x.png", 1024],
];
for (const [name, size] of iosSizes) {
  await render(fullIcon, path.join(OUT, "ios-appicon", name), size);
}

// ---- verification: flatten adaptive fg onto dark bg, check bubble coverage ----
const fgFlattened = await sharp(path.join(OUT, "android-adaptive", "ic_launcher_foreground.png"))
  .flatten({ background: "#07182c" }).stats();
console.log("fg red mean on dark bg (expect > 30 if bubble present):", fgFlattened.channels[0].mean.toFixed(1));
const ios = await sharp(path.join(OUT, "ios-appicon", "Icon-App-1024x1024@1x.png"));
const iosMeta = await ios.metadata();
const iosBottom = await ios.clone().extract({ left: 0, top: Math.floor(iosMeta.height * 0.78), width: iosMeta.width, height: Math.floor(iosMeta.height * 0.22) }).stats();
console.log("ios bottom-band red mean (text zone, expect > 40 if text present):", iosBottom.channels[0].mean.toFixed(1));
console.log("textWidth:", textWidth.toFixed(1), "textBBoxTop:", textBBoxTop.toFixed(1));
console.log("icons regenerated OK");
