# numbers-station

Secret messages made of numbers, like the ones spies wrote down from the radio. Post them anywhere, in public. Each message uses one page of a one-time pad, and [1Claw](https://1claw.co) lets each page be opened **once**. After that nobody can read the message again, not even the two people who exchanged it.

![demo](docs/demo.gif)

## Why I built this

_Build log #25._

- **Goal:** Use the one cipher that can't be broken by computing power, and solve its old problem: never use a page twice, and burn it afterwards.
- **Snag:** Counting pages in a file is fragile. Restore a backup of that file and the sender uses a page again, which is the one mistake a pad doesn't forgive.
- **Fix:** Each page is stored as two secrets, one per side, each with a limit of one read. 1Claw keeps the count. Two reads at the same instant can both get through, so the sender first claims the page by writing a secret: only one writer can ever get version 1.
- **What I learned:** The read limit is also an alarm. If a stranger opens your page first, you get the 410, and you know.

## How 1Claw is used

| Feature | File | Endpoint |
|---|---|---|
| Pages that open once | `src/numbers-station.ts` `print` | `PUT /v1/vaults/:id/secrets/*path` with `max_access_count: 1` |
| The sender can open only its copies, the receiver only the others | `src/numbers-station.ts` `print` | `POST /v1/vaults/:id/policies` (`client.access.grantAgent`) |
| Two senders never share a page | `src/numbers-station.ts` `send` | `PUT` on `claim/<page>`, version 1 wins |
| Tear off a page | `src/numbers-station.ts` `send`, `receive` | `GET /v1/vaults/:id/secrets/*path`, then 410 |
| Burn the book | `src/numbers-station.ts` `burn` | `DELETE` on pages and policies |

## Use

Node 22.18 or newer, and two agents pinned to one vault.

```bash
npm install
cp .env.example .env
alias numbers='node --env-file=.env src/cli.ts'

numbers print summer --from agent-a --to agent-b --pages 20      # you
numbers send summer "meet at noon"                               # agent-a, prints the numbers
numbers read summer "00001 18322 ..."                            # agent-b
numbers burn summer                                              # you
```

A message can be up to 250 bytes. One direction per book: print a second one for the answers.

## Limits

- 1Claw stores the pages until they are opened, so you trust 1Claw and whoever owns the vault. Opening a page by hand in the dashboard also uses it up.
- The alarm has a gap: a stranger who opens a page in the same instant as the receiver can go unnoticed.
- A book name can be used once.
- The text has the pad's perfect secrecy. The check that nobody changed the numbers is an HMAC, cut to 8 bytes, with a key from the same page.
- A changed message is noticed, but the page is gone by then. Ask for the message again on a new page.
- Anyone can see that you sent something, when, and roughly how long it is.
- A hobby project. It has had no outside review.

## Tests

```bash
npm test         # mocked, no API calls
npm run smoke    # one live run (ONECLAW_SMOKE=1, about 40 calls)
```

## License

MIT
