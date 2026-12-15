#!/usr/bin/env node
// You (ONECLAW_API_KEY):
//   numbers print <book> --from <agent> --to <agent> [--pages 10]    |   numbers burn <book>
// Sender and receiver (each with its own ONECLAW_AGENT_API_KEY):
//   numbers send <book> "<text>"                                     |   numbers read <book> "<numbers>"
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { book, burn, client, must, print, receive, send } from "./numbers-station.ts";

const env = (name: string) => process.env[name] || (() => { throw new Error(`set ${name}`); })();
try {
  const { values: o, positionals: [cmd, name = "", text = ""] } = parseArgs({ allowPositionals: true, options: { from: { type: "string" }, to: { type: "string" }, pages: { type: "string", default: "10" } } });
  if (!["print", "burn", "send", "read"].includes(cmd)) throw new Error('usage: numbers print <book> --from <agent> --to <agent> [--pages 10] | send <book> "<text>" | read <book> "<numbers>" | burn <book>');
  book(name);
  const vault = env("ONECLAW_VAULT_ID");
  if (cmd === "print" || cmd === "burn") {
    const h = client(env("ONECLAW_API_KEY"));
    if (cmd === "burn") { await burn(h, vault, name); console.log(`${name}: burned`); }
    else {
      const { agents } = must("list agents", await h.agents.list());
      const id = (who?: string) => { const hits = agents.filter((a) => a.name === who || a.id === who); if (hits.length !== 1) throw new Error(`${hits.length} agents are called "${who}"`); return hits[0].id; };
      await print(h, vault, name, Number(o.pages), id(o.from), id(o.to));
      console.log(`${name}: ${o.pages} pages from ${o.from} to ${o.to}. Each one opens once per side.`);
    }
  } else {
    const a = client(env("ONECLAW_AGENT_API_KEY"));
    if (cmd === "read") console.log((await receive(a, vault, name, text)).replace(/[\x00-\x09\x0b-\x1f\x7f-\x9f]/g, "?"));
    else {
      const hint = `.1claw/${name}.next`; // only saves time: 1Claw decides whether a page still opens
      let from = 1;
      try { from = Math.max(1, Number.parseInt(readFileSync(hint, "utf8"), 10) || 1); } catch { /* first message */ }
      const r = await send(a, vault, name, text, from);
      mkdirSync(".1claw", { recursive: true });
      writeFileSync(hint, String(r.page + 1));
      console.log(r.message.replace(/((?:\d{5} ){11}\d{5}) /g, "$1\n")); // 12 groups a line: `read` ignores line breaks
    }
  }
} catch (e) {
  console.error(`numbers: ${(e as Error).message}`);
  process.exitCode = 1;
}
