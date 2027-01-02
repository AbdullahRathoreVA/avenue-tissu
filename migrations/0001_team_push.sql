-- Order notifications on the team's phones (Web Push from the back office, src/worker/team-push.ts), 27 Dec 2026.
-- The Worker also runs these statements itself before its first use (CREATE ... IF NOT EXISTS), like every other table
-- of the shop, so the feature works without applying this file; it is the written record of the schema, and
-- `npx wrangler@4 d1 migrations apply linore-demo-chats --remote` may apply it at any time (it changes nothing that exists).
-- tests/team-push.test.ts checks that this file and src/worker/team-push-schema.ts say exactly the same.

-- one row per device (browser) that receives the notifications: its push service address and its two public keys
-- (RFC 8291 p256dh and auth), whose they are ('owner' or a staff id), the name shown in the back office and when it was added
CREATE TABLE IF NOT EXISTS team_push (id TEXT PRIMARY KEY, endpoint TEXT NOT NULL UNIQUE, p256dh TEXT NOT NULL, auth TEXT NOT NULL, who TEXT NOT NULL, name TEXT NOT NULL, created_at TEXT NOT NULL, last_ok TEXT, fails INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS team_push_who ON team_push (who);
-- one row per event already notified (« order:<id> », « request:<id> », « chat:<sid>:<time> »): the first writer sends, a repeat never does
CREATE TABLE IF NOT EXISTS team_push_sent (event TEXT PRIMARY KEY, at TEXT NOT NULL, sent INTEGER NOT NULL DEFAULT 0, failed INTEGER NOT NULL DEFAULT 0);
-- the last hour of visit, chat and look alerts is counted through this index (worker/team-push.ts notifyCapped)
CREATE INDEX IF NOT EXISTS team_push_sent_at ON team_push_sent (at);
-- what went wrong, for the back office (the newest 200 rows are kept): never a customer's data
CREATE TABLE IF NOT EXISTS team_push_log (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, event TEXT NOT NULL, device TEXT, outcome TEXT NOT NULL, detail TEXT);
-- the kinds of alerts a device switched off (« visit », « chat », comma-separated; worker/team-push.ts MUTABLE)
CREATE TABLE IF NOT EXISTS team_push_prefs (device TEXT PRIMARY KEY, mute TEXT NOT NULL);
