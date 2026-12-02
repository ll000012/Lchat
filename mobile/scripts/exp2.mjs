// Finer experiment v2: capture all results to file
import sharp from "sharp";
import { writeFileSync, appendFileSync } from "node:fs";

const LOG = "D:/LChat/mobile/scripts/exp2-out.txt";
writeFileSync(LOG, "", "utf-8");
const U = 16;
const bubblePath = [
  `M${51 * U} ${29.4 * U}`, `c0 ${10.1 * U} -${8.6 * U} ${18 * U} -${19.2 * U} ${18 * U}`,
  `-${2.2 * U} 0 -${4.3 * U} -${0.3 * U} -${6.2 * U} -${0.9 * U}`, `L${13 * U} ${51 * U}`,
  `l${3.4 * U} -${8.1 * U}`, `c-${2.2 * U} -${3.1 * U} -${3.4 * U} -${6.9 * U} -${3.4 * U} -${11.1 * U}`,
  `0 -${10.1 * U} ${8.6 * U} -${18 * U} ${19 * U} -${18 * U}`, `s${19 * U} ${7.9 * U} ${19 * U} ${17.6 * U}Z`,
].join("");
const wrapSvg = (body) => `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">${body}</svg>`;
const bubble = `<path d="${bubblePath}" fill="#fff" opacity="0.96"/>`;

const variants = {
  t1: `translate(512,512) scale(0.52) translate(-512,-512)`,
  t2: `translate(512,440) scale(0.90) translate(-512,-512)`,
  t3: `translate(512,440)`,
  t4: `scale(0.52)`,
  t5: `translate(512,512) scale(0.52)`,
  t6: `translate(512,440) scale(0.52)`,
  t7: `translate(512,440) scale(0.52) translate(0,0)`,
  t8: `translate(512 440) scale(0.52) translate(-512 -512)`,
  t9: `translate(512,440) scale(0.52) translate(-512,-512) rotate(0)`,
};
for (const [name, tr] of Object.entries(variants)) {
  try {
    const svg = wrapSvg(`<g transform="${tr}">${bubble}</g>`);
    const png = `D:/LChat/mobile/icons-src/exp2-${name}.png`;
    writeFileSync(`D:/LChat/mobile/icons-src/exp2-${name}.svg`, svg, "utf-8");
    await sharp(Buffer.from(svg), { density: 300 }).resize(432, 432).png().toFile(png);
    const s = await sharp(png).flatten({ background: "#07182c" }).stats();
    appendFileSync(LOG, `${name} "${tr}" -> ${s.channels[0].mean.toFixed(1)}\n`, "utf-8");
  } catch (e) {
    appendFileSync(LOG, `${name} ERROR ${e.message}\n`, "utf-8");
  }
}
console.log("done");
