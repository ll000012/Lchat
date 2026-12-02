// Deploy generated icons into Android project res (density-scaled adaptive layers)
import TextToSVG from "text-to-svg";
import sharp from "sharp";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const ROOT = "D:/LChat/mobile";
const RES = path.join(ROOT, "android/app/src/main/res");
const ICON = path.join(ROOT, "icons-src");

// --- rebuild adaptive layer SVGs at source size ---
const tts = TextToSVG.loadSync("C:/Windows/Fonts/arialbd.ttf");
const FONT_SIZE = 145, ASC = 0.905;
const textSvg = tts.getSVG("LChat", { x: 0, y: 0, fontSize: FONT_SIZE, anchor: "top left", attributes: { fill: "#fff" } });
const textWidth = parseFloat(textSvg.match(/width="([\d.]+)"/)[1]);
const textPathD = textSvg.replace(/^[\s\S]*?<path/, "<path").replace(/<\/svg>\s*$/, "").trim();
const textBBoxTop = 938 - ASC * FONT_SIZE;
const bubblePath = "M816 470.4 c0 161.6 -137.6 288 -307.2 288 -35.2 0 -68.8 -4.8 -99.2 -14.4 L208 816 l54.4 -129.6 c-35.2 -49.6 -54.4 -110.4 -54.4 -177.6 0 -161.6 137.6 -288 304 -288 s304 126.4 304 281.6 Z";
const dots = `<circle cx="380.8" cy="464" r="38.4" fill="#0aa0e6"/><circle cx="512" cy="464" r="38.4" fill="#0aa0e6"/><circle cx="643.2" cy="464" r="38.4" fill="#0aa0e6"/>`;
const gradientDef = `<linearGradient id="g" x1="128" y1="64" x2="896" y2="960" gradientUnits="userSpaceOnUse"><stop stop-color="#2ac7ff"/><stop offset="1" stop-color="#0497df"/></linearGradient>`;
const markGroup = (transform) => `<g transform="${transform}"><path d="${bubblePath}" fill="#fff" opacity="0.96"/>${dots}<g transform="translate(${(512 - textWidth / 2).toFixed(2)}, ${textBBoxTop.toFixed(2)})">${textPathD}</g></g>`;
const wrapSvg = (body) => `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">${body}</svg>`;
const adaptiveFgSvg = wrapSvg(markGroup("translate(512,440) scale(0.52) translate(-512,-512)"));
const adaptiveBgSvg = wrapSvg(`<defs>${gradientDef}</defs><rect width="1024" height="1024" fill="url(#g)"/>`);

// --- density -> px (108dp base) ---
const densities = { "mipmap-mdpi": 108, "mipmap-hdpi": 162, "mipmap-xhdpi": 216, "mipmap-xxhdpi": 324, "mipmap-xxxhdpi": 432 };
const legacySizes = { "mipmap-mdpi": 48, "mipmap-hdpi": 72, "mipmap-xhdpi": 96, "mipmap-xxhdpi": 144, "mipmap-xxxhdpi": 192 };

async function renderSvg(svg, file, size) {
  mkdirSync(path.dirname(file), { recursive: true });
  await sharp(Buffer.from(svg), { density: 300 }).resize(size, size).png().toFile(file);
}

for (const [dir, size] of Object.entries(densities)) {
  await renderSvg(adaptiveBgSvg, path.join(RES, dir, "ic_launcher_background.png"), size);
  await renderSvg(adaptiveFgSvg, path.join(RES, dir, "ic_launcher_foreground.png"), size);
}
for (const [dir, size] of Object.entries(legacySizes)) {
  const src = path.join(ICON, "android-legacy", dir);
  await sharp(path.join(src, "ic_launcher.png")).resize(size, size).png().toFile(path.join(RES, dir, "ic_launcher.png"));
  await sharp(path.join(src, "ic_launcher_round.png")).resize(size, size).png().toFile(path.join(RES, dir, "ic_launcher_round.png"));
}

// --- adaptive XMLs -> gradient background ---
const xml = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@mipmap/ic_launcher_background"/>
    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>
</adaptive-icon>
`;
writeFileSync(path.join(RES, "mipmap-anydpi-v26/ic_launcher.xml"), xml, "utf-8");
writeFileSync(path.join(RES, "mipmap-anydpi-v26/ic_launcher_round.xml"), xml, "utf-8");
console.log("android icons deployed");
