import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { book, burn, decrypt, encrypt, parse, print, receive, send } from "../src/numbers-station.ts";

const page = () => randomBytes(284).toString("base64"), ok = (data: unknown) => ({ data, error: null, meta: { status: 200 } }), fail = (status: number) => ({ data: null, error: { message: "no" }, meta: { status } });
/** A vault that honours max_access_count like 1Claw does. */
function vault() {
  const s = new Map<string, { value: string; left: number }>(), n = new Map<string, number>(), grants: any[] = [];
  return { s, grants, c: {
    secrets: { list: async (_v: string, p: string) => ok({ secrets: [...s.keys()].filter((k) => k.startsWith(p)).map((path) => ({ path })) }), set: async (_v: string, p: string, value: string, o: any) => (s.set(p, { value, left: o.max_access_count ?? 1 }), n.set(p, (n.get(p) ?? 0) + 1), ok({ version: n.get(p) })), get: async (_v: string, p: string) => { const x = s.get(p); return !x ? fail(404) : x.left-- > 0 ? ok({ value: x.value }) : fail(410); }, delete: async (_v: string, p: string) => (s.delete(p), ok(null)) },
    access: { grantAgent: async (_v: string, agent: string, perms: string[], o: any) => (grants.push({ id: String(grants.length), agent, perms, secret_path_pattern: o.secretPathPattern }), ok({})), listGrants: async () => ok({ policies: [...grants] }), revoke: async (_v: string, id: string) => (grants.splice(grants.findIndex((g) => g.id === id), 1), ok(null)) },
  } as never };
}

test("round trip for every length, and the length is rounded up", () => {
  for (const text of ["x", "meet at noon", "ș".repeat(125), "a".repeat(250)]) { const k = page(), m = encrypt(k, "b", 7, text), p = parse(m); assert.equal(p.page, 7); assert.equal(decrypt(k, "b", 7, p.bytes), text); assert.match(m, /^(\d{5} )*\d{5}$/); }
  assert.equal(encrypt(page(), "b", 1, "x").length, encrypt(page(), "b", 1, "ten  chars").length);
  for (const bad of ["", "a".repeat(251)]) assert.throws(() => encrypt(page(), "b", 1, bad), /1 to 250/);
});
test("a changed number, another page or another book is noticed", () => {
  const k = page(), { bytes } = parse(encrypt(k, "b", 1, "pay 100"));
  for (let i = 0; i < bytes.length; i++) { const x = Buffer.from(bytes); x[i] ^= 1; assert.throws(() => decrypt(k, "b", 1, x), /changed on the way/); }
  assert.throws(() => decrypt(k, "b", 2, bytes)); assert.throws(() => decrypt(k, "c", 1, bytes)); assert.throws(() => decrypt(page(), "b", 1, bytes));
});
test("each message takes a new page, also when the sender forgot where it was", async () => {
  const v = vault(); await print(v.c, "V", "b", 2, "S", "R");
  const one = await send(v.c, "V", "b", "same text"), two = await send(v.c, "V", "b", "same text");
  assert.deepEqual([one.page, two.page], [1, 2]); assert.notEqual(one.message.slice(6), two.message.slice(6));
  await assert.rejects(send(v.c, "V", "b", "third"), /used up/);
  assert.equal(await receive(v.c, "V", "b", two.message), "same text"); assert.equal(await receive(v.c, "V", "b", one.message), "same text");
});
test("a message opens once, and a stranger who opened the page first is noticed", async () => {
  const v = vault(); await print(v.c, "V", "b", 1, "S", "R"); const { message } = await send(v.c, "V", "b", "hello");
  await receive(v.c, "V", "b", message); await assert.rejects(receive(v.c, "V", "b", message), /someone else has read/);
});
test("broken input does not cost a page", async () => {
  const v = vault(); await print(v.c, "V", "b", 1, "S", "R");
  await assert.rejects(send(v.c, "V", "b", "a".repeat(300)), /1 to 250/); for (const m of ["hello", "00001 123", `00001 ${"9".repeat(60)}`]) await assert.rejects(receive(v.c, "V", "b", m), /not a/);
  assert.ok([...v.s.values()].every((x) => x.left === 1));
});
test("each agent gets its own side of the pad, burn removes everything", async () => {
  const v = vault(); await print(v.c, "V", "b", 1, "S", "R");
  assert.deepEqual(v.grants.map((g) => [g.agent, g.perms.join(), g.secret_path_pattern]), [["S", "read", "numbers/b/out/*"], ["S", "write", "numbers/b/claim/*"], ["R", "read", "numbers/b/in/*"]]);
  await assert.rejects(print(v.c, "V", "b", 1, "S", "R"), /already exists/); await assert.rejects(print(v.c, "V", "c", 1, "S", "S"), /two agents/);
  await burn(v.c, "V", "b"); assert.equal(v.s.size + v.grants.length, 0); await assert.rejects(print(v.c, "V", "b", 1, "S", "R"), /existed before/); assert.equal(v.s.size, 0); assert.throws(() => book("../x"));
});
test("two sends at the same instant never share a page, even when both reads would succeed", async () => {
  const v = vault(); await print(v.c, "V", "b", 6, "S", "R"); for (const x of v.s.values()) x.left = 99;
  const pages = (await Promise.all([1, 2, 3].map((i) => send(v.c, "V", "b", `m${i}`)))).map((m) => m.page);
  assert.equal(new Set(pages).size, 3);
});
