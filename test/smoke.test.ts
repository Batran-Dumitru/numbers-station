import { test } from "node:test";
import assert from "node:assert/strict";
import { burn, client, must, print, receive, send } from "../src/numbers-station.ts";

test("live: one message, one read, wrong side refused", { skip: process.env.ONECLAW_SMOKE !== "1" }, async () => {
  const h = client(process.env.ONECLAW_API_KEY!), vault = process.env.ONECLAW_VAULT_ID!, b = `smoke-${Date.now()}`, keys = [process.env.SENDER_KEY!, process.env.RECEIVER_KEY!];
  const [s, r] = await Promise.all(keys.map(async (k) => must("me", await client(k).agents.getSelf()).id));
  try {
    await print(h, vault, b, 8, s, r);
    const S = client(keys[0]), R = client(keys[1]), m = await send(S, vault, b, "Ne vedem la șase.");
    assert.equal((await S.secrets.get(vault, `numbers/${b}/in/00001`)).meta?.status, 403);
    assert.equal(await receive(R, vault, b, m.message), "Ne vedem la șase.");
    await assert.rejects(receive(R, vault, b, m.message), /already opened/);
    const two = await Promise.all([send(S, vault, b, "a", 2), send(S, vault, b, "b", 2)]);
    assert.notEqual(two[0].page, two[1].page);
  } finally { await burn(h, vault, b); }
});
