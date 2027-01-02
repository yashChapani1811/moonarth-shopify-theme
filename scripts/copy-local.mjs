#!/usr/bin/env node
// Runs copy-store-content.mjs from a normal computer instead of GitHub Actions.
// Asks for the app details (hidden while typing, kept in memory only, never
// written to disk), does a dry run, and copies for real only after you type COPY.
// Windows: double-click "Copy to client store.cmd". Needs Node 18+.
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SOURCE_STORE = "we3b-e4sg8a-9v.myshopify.com";
const TARGET_STORE = "fxv1x3-uj.myshopify.com";
const here = path.dirname(fileURLToPath(import.meta.url));

// Shows * instead of the typed or pasted text. Without hide, shows the text.
function ask(label, { hide = false } = {}) {
  return new Promise((resolve) => {
    const { stdin, stdout } = process;
    let value = "";
    stdout.write(label);
    stdin.setRawMode(true);
    stdin.setEncoding("utf8");
    stdin.resume();
    const onData = (chunk) => {
      for (const ch of chunk.replace(/\x1b\[[0-9;]*[A-Za-z~]/g, "")) {
        if (ch === "\u0003") { stdout.write("\n"); process.exit(1); }
        if (ch === "\r" || ch === "\n") {
          if (!value.trim()) continue;
          stdin.off("data", onData);
          stdin.setRawMode(false);
          stdin.pause();
          stdout.write("\n");
          resolve(value.trim());
          return;
        }
        if (ch === "\u007f" || ch === "\b") {
          if (value) { value = value.slice(0, -1); stdout.write("\b \b"); }
        } else if (ch >= " ") {
          value += ch;
          stdout.write(hide ? "*" : ch);
        }
      }
    };
    stdin.on("data", onData);
  });
}

function run(creds, dryRun) {
  const env = {
    ...process.env, ...creds, SOURCE_STORE, TARGET_STORE,
    STRIP_HANDLE_PREFIX: "moonarth-", RENAME_BRAND: "Moonarth=>Dazzluxe",
    DRY_RUN: String(dryRun), ONLY: "",
  };
  // The copy script reads the theme's JSON files relative to the theme folder.
  return spawnSync(process.execPath, [path.join(here, "copy-store-content.mjs")], { cwd: path.dirname(here), env, stdio: "inherit" }).status === 0;
}

if (!process.stdin.isTTY) { console.error("Run this in a normal terminal window."); process.exit(1); }

console.log(`Copy content: ${SOURCE_STORE} (yours) -> ${TARGET_STORE} (client)\n`);
console.log("Paste with right-click or Ctrl+V, then press Enter. Pasted text shows as ***.\n");
const creds = {
  SOURCE_CLIENT_ID: await ask("YOUR store app   - Client ID: ", { hide: true }),
  SOURCE_CLIENT_SECRET: await ask("YOUR store app   - Secret:    ", { hide: true }),
  TARGET_CLIENT_ID: await ask("CLIENT store app - Client ID: ", { hide: true }),
  TARGET_CLIENT_SECRET: await ask("CLIENT store app - Secret:    ", { hide: true }),
};

console.log("\n--- TEST RUN: nothing is written ---\n");
if (!run(creds, true)) {
  console.log("\nThe test run failed. Nothing was copied. Send a screenshot of the error above.");
  process.exit(1);
}
const answer = await ask("\nTest run finished. Type COPY to copy for real, or NO to stop: ");
if (answer.toUpperCase() !== "COPY") { console.log("Stopped. Nothing was copied."); process.exit(0); }
console.log("\n--- COPYING ---\n");
if (!run(creds, false)) {
  console.log("\nThe copy stopped with an error. It is safe to run again. Send a screenshot of the error above.");
  process.exit(1);
}
console.log("\nCopy finished. Send a screenshot of the summary above.");
