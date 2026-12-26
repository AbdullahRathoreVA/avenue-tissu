# Contract: Lina's chat between the shop (package S) and the server and back office (package A)

Owner's point 11 of 3 December 2026. Written in the owner stage of package S,
from what package A built on `omega/a` (`src/worker/chat.ts`, `src/worker/chat-live.ts`, `src/client/forms.ts`,
`src/client/admin-chat-care.ts`, commits `be334cd`, `2016d33`, `e8ca6d5`) and what the shop does on `omega/s`
(`src/client/concierge-ui.ts`, `src/client/site.ts`, `src/views/site.ts`). Both halves meet only through what is written
here; a change to any line below changes both packages.

## 1. The chat id

| Item | Rule |
|---|---|
| Value | 18 characters from `crypto.randomUUID()`, made in the visitor's browser; the server accepts `^[A-Za-z0-9-]{8,40}$`. |
| This tab | `sessionStorage['linore.sid']`. |
| This device | `localStorage['linore.chat.keep'] = {"sid": "...", "at": <ms>}`, written after every exchange (S) and by the bridge (A); read back for 30 days. A visitor who returns within 30 days keeps the same conversation. |
| Exchanges | `localStorage['linore.chats']`: the last 200 `{at, sid, q, a, lang, engine, products}` (S writes; A's bridge reads it only to know the visitor has chatted). |
| Privacy | The id is the only key to a conversation. Nothing personal is stored; the server returns only the team's own messages for an id. |

## 2. `POST /api/chat` (A serves, S calls)

Request (unchanged): `{ lang, page, sid, messages: [{role, content}] (last 8), image?, candidates? }`.

| Answer | Meaning | What the shop shows |
|---|---|---|
| `{ text, products: [{id}], handoff, lang, engine }` | A model answered; the server saved the text. | The text, up to 3 fabric cards, "Send to the team" when `handoff`. |
| same, with `person: true` | The visitor needs a person (any language: asked for one, an order, delivery or payment problem, a complaint, a return, a large or custom order, a call or WhatsApp, an angry tone, two answers that could not help). The conversation is flagged « Besoin d'une personne » in the admin and the team's phones are alerted. | The model's text (it says the message is passed on), the button reads "Leave my e-mail", and the bridge starts at once. |
| `{ text, engine: 'person', person: true, products: [] }` | A person of the shop answered in the last 15 minutes: no model was called; the text is the "a person is answering" note, or the team's unread replies. | The text in the person style (green edge), no button. |
| `{ fallback: true }` | No model could answer. The server works out the rules-based answer with the same `src/core/concierge.ts` and saves its text. | The browser's rules-based answer (same function, same catalogue, same words). |
| `{ fallback: true, person: true }` | No model answered and the message needs a person; it is flagged and the team alerted. | `c.human` in the page language ("I have passed your message to the team: a person from the shop will answer you here, in this chat…"), "Leave my e-mail", never a fabric suggestion. |

The server saves every message with the text of its answer whichever engine wrote it (`engine` = the model id, `rules`
or `person`), the visitor's device, the language they wrote in and the need, in the additive columns of `chats`.

## 3. `GET /api/chat/live?sid=&after=&b=1` (A serves, A's bridge calls)

Answer `{ person, messages: [{ id, at, text, lang? }] }`: the team's replies for that id after `after`. Same origin
only, 40 requests a minute per device. `b=1` tells the server the page shows the replies itself, so `/api/chat` does
not repeat them. The bridge asks every 6 s while the chat is open or a person is answering, every 30 s otherwise,
nothing after 30 quiet minutes, and never before the visitor has chatted.

## 4. The bridge (A writes `src/client/forms.ts`, S loads it)

- The build sets `<body data-forms>` when `src/views/contact.ts` exists (contract C4). Without it the shop never
  requests `forms.js`.
- The shop imports `./forms.js` and calls `chatBridge()` (idempotent) when the chat panel opens, after every answer
  with `person`, and on every page for a visitor whose `linore.chat.keep` is under 30 days old; `bindShopForms()` also
  calls it on pages with a newsletter or contact form.
- The bridge puts each reply in the open panel (`.cg .cg-log`, a `div.msg.bot.team[data-team=<id>]` headed
  "From the shop's team" in the page language), shows a small notice with "Open" when the panel is closed, and the
  note "A person from the shop is answering you" while the AI is quiet.
- "Send to the team" / "Leave my e-mail" calls `sendToTeam(email, asked)` (a lead in the owner's CRM, origin AI chat)
  and shows `handoffText(ok)`; without the bridge the shop keeps its demo ticket.

## 5. Back office (A only)

`GET /api/admin/chats/threads | needs | thread?sid=`, `POST /api/admin/chats/reply | handled | release | translate`, all
owner-only. A reply makes the AI quiet in that conversation for 15 minutes (`QUIET_MS`) and clears the "needs a person"
flag; "Release" gives it back early. The admin says which language to reply in (`replyLang`, short or unclear messages
fall back to the page language) and translates a reply with one tap, keeping the original.

## 6. Language

The shop's cards and the rules-based answer follow `detectLang` (`src/core/search.ts`). Fixed by S on 3 December: a
plain English question ("What are your best products") was read as German from one fuzzy match. Everyday words of each
language now count, fuzzy matches no longer vote, and short or unclear messages keep the page language
(`tests/omega-chat.test.ts`). The admin's reply language is A's `replyLang`.

## 7. Tests

S: `tests/omega-chat.test.ts`, and the browser journey in `tests/omega-chat-probe.mjs` (fake server answers for the
five shapes above). A: `tests/admin-chats.test.ts` and the chat journeys of `tests/e2e-admin.mjs`.
