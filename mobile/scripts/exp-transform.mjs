// Experiment: find why bubble renders in full icon but not adaptive foreground
import TextToSVG from "text-to-svg";
import sharp from "sharp";
import { writeFileSync } from "node:fs";

const tts = TextToSVG.loadSync("C:/Windows/Fonts/arialbd.ttf");
const FONT_SIZE = 145, ASC = 0.905;
const textSvg = tts.getSVG("LChat", { x: 0, y: 0, fontSize: FONT_SIZE, anchor: "top left", attributes: { fill: "#fff" } });
const textWidth = parseFloat(textSvg.match(/width="([\d.]+)"/)[1]);
const textPathD = textSvg.replace(/^[\s\S]*?<path/, "<path").replace(/<\/svg>\s*$/, "").trim();
const textBBoxTop = 938 - ASC * FONT_SIZE;

const U = 16;
const bubblePath = [
  `M${51 * U} ${29.4 * U}`, `c0 ${10.1 * U} -${8.6 * U} ${18 * U} -${19.2 * U} ${18 * U}`,
  `-${2.2 * U} 0 -${4.3 * U} -${0.3 * U} -${6.2 * U} -${0.9 * U}`, `L${13 * U} ${51 * U}`,
  `l${3.4 * U} -${8.1 * U}`, `c-${2.2 * U} -${3.1 * U} -${3.4 * U} -${6.9 * U} -${3.4 * U} -${11.1 * U}`,
  `0 -${10.1 * U} ${8.6 * U} -${18 * U} ${19 * U} -${18 * U}`, `s${19 * U} ${7.9 * U} ${19 * U} ${17.6 * U}Z`,
].join("");
const dot = (x, y, r) => `<circle cx="${x * U}" cy="${y * U}" r="${r * U}" fill="#0aa0e6"/>`;
const dots = dot(23.8, 29, 2.4) + dot(32, 29, 2.4) + dot(40.2, 29, 2.4);

const markGroup = (transform) => `<g transform="${transform}">
  <path d="${bubblePath}" fill="#fff" opacity="0.96"/>
  ${dots}
  <g transform="translate(${(512 - textWidth / 2).toFixed(2)}, ${textBBoxTop.toFixed(2)})">${textPathD}</g>
</g>`;
const wrapSvg = (body) => `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">${body}</svg>`;

const variants = {
  A_full: markGroup("translate(512,512) scale(0.90) translate(-512,-512)"),
  B_adaptive: markGroup("translate(512,440) scale(0.52) translate(-512,-512)"),
  C_bubble_only_noTransform: `<path d="${bubblePath}" fill="#fff" opacity="0.96"/>${dots}`,
  D_adaptive_noText: `<g transform="translate(512,440) scale(0.52) translate(-512,-512)"><path d="${bubblePath}" fill="#fff" opacity="0.96"/>${dots}</g>`,
};

for (const [name, body] of Object.entries(variants)) {
  const svg = wrapSvg(body);
  const file = `D:/LChat/mobile/icons-src/exp-${name}.png`;
  writeFileSync(`D:/LChat/mobile/icons-src/exp-${name}.svg`, svg, "utf-8");
  await sharp(Buffer.from(svg), { density: 300 }).resize(432, 432).png().toFile(file);
  const s = await sharp(file).flatten({ background: "#07182c" }).stats();
  console.log(name, "red mean on dark:", s.channels[0].mean.toFixed(1));
}
