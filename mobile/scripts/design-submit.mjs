// Submit XML payload to design-cli via stdin (Node equivalent of the skill's Python template)
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const cli = "C:\\Users\\user\\AppData\\Local\\Doubao\\User Data\\Profile 2\\sandbox_envs_dir\\envs\\1a988f2b-7ce0-47cf-a42a-14d061138d91\\override_dlcs\\design-cli.exe";
const workspaceId = process.argv[2];
const xmlFile = process.argv[3];
const command = process.argv[4] ?? "+create";

const xmlText = readFileSync(xmlFile, "utf-8");
const payload = Buffer.from(xmlText, "utf-8");
if (payload.length > 1024 * 1024) throw new Error("XML > 1MB");

const args = ["design-workspace", command, "--canvas-workspace-id", workspaceId, "--input", "-"];
const child = spawn(cli, args, { stdio: ["pipe", "pipe", "pipe"] });
child.stdin.end(payload);
let out = "", err = "";
child.stdout.on("data", (d) => (out += d));
child.stderr.on("data", (d) => (err += d));
child.on("close", (code) => {
  console.log("EXIT", code);
  if (out) console.log("STDOUT", out);
  if (err) console.log("STDERR", err);
});
