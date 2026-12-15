// numbers-station: one-time-pad messages. Every page of the pad is a 1Claw secret that opens exactly once.
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { createClient, type OneclawResponse } from "@1claw/sdk";

export const API = process.env.ONECLAW_BASE_URL || "https://api.1claw.co";
export type Client = ReturnType<typeof createClient>;
export const client = (apiKey: string): Client => createClient({ baseUrl: API, apiKey });

export function must<T>(label: string, res: OneclawResponse<T>): T {
  if (res.meta?.status === 402) throw new Error(`${label}: HTTP 402 (quota or payment). Stopping, do not retry.`);
  if (res.error) throw new Error(`${label}: HTTP ${res.meta?.status} ${res.error.detail ?? res.error.message}`);
  return res.data as T;
}

const MAC_KEY = 32, MAC = 8, PAD = 252, MAX_TEXT = PAD - 2;
export const book = (name: string) => {
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(name)) throw new Error(`book name may use letters, digits, - and _ only, got "${name}"`);
  return `numbers/${name}`;
};
const pagePath = (b: string, side: "out" | "in" | "claim", page: number) => `${book(b)}/${side}/${String(page).padStart(5, "0")}`;

/**
 * Print a pad. Each page is stored twice, once for the sender and once for the receiver, and each copy can be read one time.
 * So a page can't be used for two messages by accident, and if a stranger reads a copy, its owner finds it gone.
 */
export async function print(h: Client, vault: string, b: string, pages: number, sender: string, receiver: string): Promise<void> {
  if (!Number.isInteger(pages) || pages < 1 || pages > 500) throw new Error("--pages must be 1 to 500");
  if (sender === receiver) throw new Error("sender and receiver must be two agents");
  if (must("check book", await h.secrets.list(vault, `${book(b)}/`)).secrets.length) throw new Error(`book "${b}" already exists`);
  for (let p = 1; p <= pages; p++) {
    const page = randomBytes(MAC_KEY + PAD).toString("base64");
    const made = await Promise.all((["out", "in"] as const).map(async (side) => must("print page", await h.secrets.set(vault, pagePath(b, side, p), page, { type: "note", max_access_count: 1 } as never))));
    // Version numbers go on after a burn, and `send` needs them to start at 1.
    if (made.some((m) => m.version !== 1)) { await burn(h, vault, b); throw new Error(`a book called "${b}" existed before. Pick a new name`); }
  }
  must("grant sender", await h.access.grantAgent(vault, sender, ["read"], { secretPathPattern: `${book(b)}/out/*` }));
  must("grant sender claims", await h.access.grantAgent(vault, sender, ["write"], { secretPathPattern: `${book(b)}/claim/*` }));
  must("grant receiver", await h.access.grantAgent(vault, receiver, ["read"], { secretPathPattern: `${book(b)}/in/*` }));
}
export async function burn(h: Client, vault: string, b: string): Promise<void> {
  const dir = `${book(b)}/`;
  for (const p of must("list policies", await h.access.listGrants(vault)).policies) if (p.secret_path_pattern.startsWith(dir)) must("revoke", await h.access.revoke(vault, p.id));
  for (const path of new Set(must("list", await h.secrets.list(vault, dir)).secrets.map((s) => s.path))) must("burn", await h.secrets.delete(vault, path));
}

const mac = (key: Buffer, b: string, page: number, cipher: Buffer) => createHmac("sha256", key).update(`${b}|${page}|`).update(cipher).digest().subarray(0, MAC);
const xor = (a: Buffer, b: Buffer) => Buffer.from(a.map((x, i) => x ^ b[i]));
const groups = (digits: string) => digits.match(/.{5}/g)!.join(" ");

export function encrypt(page64: string, b: string, page: number, text: string): string {
  const key = Buffer.from(page64, "base64"), plain = Buffer.from(text, "utf8");
  if (key.length !== MAC_KEY + PAD) throw new Error("damaged page");
  if (!plain.length || plain.length > MAX_TEXT) throw new Error(`a message is 1 to ${MAX_TEXT} bytes`);
  // Length first, then zeros up to the next step of 20 bytes, so the number of groups says little about the text.
  const body = Buffer.alloc(Math.ceil((plain.length + 2 + MAC) / 20) * 20 - MAC);
  body.writeUInt16BE(plain.length); plain.copy(body, 2);
  const cipher = xor(body, key.subarray(MAC_KEY));
  const bytes = Buffer.concat([cipher, mac(key.subarray(0, MAC_KEY), b, page, cipher)]);
  return groups(String(page).padStart(5, "0") + [...bytes].map((x) => String(x).padStart(3, "0")).join(""));
}
export function parse(message: string): { page: number; bytes: Buffer } {
  const digits = message.replace(/\s+/g, "");
  if (!/^\d{5}(\d{60})+$/.test(digits)) throw new Error("this is not a complete message");
  const values = digits.slice(5).match(/\d{3}/g)!.map(Number);
  if (values.some((v) => v > 255) || values.length > PAD + MAC) throw new Error("this is not a numbers-station message");
  return { page: Number(digits.slice(0, 5)), bytes: Buffer.from(values) };
}
export function decrypt(page64: string, b: string, page: number, bytes: Buffer): string {
  const key = Buffer.from(page64, "base64"), cipher = bytes.subarray(0, -MAC);
  if (!timingSafeEqual(mac(key.subarray(0, MAC_KEY), b, page, cipher), bytes.subarray(-MAC))) throw new Error("the numbers were changed on the way, or this is another book");
  const body = xor(cipher, key.subarray(MAC_KEY));
  return body.subarray(2, 2 + body.readUInt16BE()).toString("utf8");
}

/** Takes the first page that still opens, starting at `from`. Returns the message and the page it used. */
export async function send(a: Client, vault: string, b: string, text: string, from = 1): Promise<{ page: number; message: string }> {
  if (!text || Buffer.byteLength(text) > MAX_TEXT) throw new Error(`a message is 1 to ${MAX_TEXT} bytes`); // before a page is spent
  for (let page = from, busy = 0; ; page++) {
    // The read limit is not enough here: two reads at the same instant can both succeed. Version numbers are never given out twice,
    // so whoever writes version 1 of the claim owns the page. A 500 means another writer was there at that moment: skip the page.
    const claim = await a.secrets.set(vault, pagePath(b, "claim", page), "taken", { type: "note" });
    if ((claim.meta?.status ?? 0) < 500 && must("claim page", claim).version !== 1) continue;
    if (claim.error) { if (++busy > 20) must("claim page", claim); continue; }
    const r = await a.secrets.get(vault, pagePath(b, "out", page));
    if (r.meta?.status === 410) continue; // used before
    if (r.meta?.status === 404) throw new Error("the pad is used up. Print a new book");
    return { page, message: encrypt(must("tear off page", r).value, b, page, text) };
  }
}
export async function receive(a: Client, vault: string, b: string, message: string): Promise<string> {
  const { page, bytes } = parse(message); // before a page is spent
  const r = await a.secrets.get(vault, pagePath(b, "in", page));
  if (r.meta?.status === 410) throw new Error(`page ${page} was already opened. If that wasn't you, someone else has read this message`);
  return decrypt(must("tear off page", r).value, b, page, bytes);
}
