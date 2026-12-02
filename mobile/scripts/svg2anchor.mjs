// Convert favicon.svg -> anchor PNG (1024x1024) using sharp
import sharp from "sharp";
import { readFileSync } from "node:fs";

const svg = readFileSync("D:/LChat/public/favicon.svg");
const out = "D:/LChat/mobile/icons-src/anchor-favicon.png";
await sharp(svg, { density: 300 })
  .resize(1024, 1024)
  .png()
  .toFile(out);
const meta = await sharp(out).metadata();
console.log("OK", out, meta.width, meta.height);
