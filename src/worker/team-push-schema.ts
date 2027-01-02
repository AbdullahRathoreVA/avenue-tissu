// The tables of the back office's order notifications (worker/team-push.ts), in one place so the workshop (a staff member
// removed or given a new code loses their devices at once) and the notifications use the same statements. The same SQL is
// written down in migrations/0001_team_push.sql (tests/team-push.test.ts compares them).
export const TEAM_PUSH_SQL = [
  'CREATE TABLE IF NOT EXISTS team_push (id TEXT PRIMARY KEY, endpoint TEXT NOT NULL UNIQUE, p256dh TEXT NOT NULL, auth TEXT NOT NULL, who TEXT NOT NULL, name TEXT NOT NULL, created_at TEXT NOT NULL, last_ok TEXT, fails INTEGER NOT NULL DEFAULT 0)',
  'CREATE INDEX IF NOT EXISTS team_push_who ON team_push (who)',
  'CREATE TABLE IF NOT EXISTS team_push_sent (event TEXT PRIMARY KEY, at TEXT NOT NULL, sent INTEGER NOT NULL DEFAULT 0, failed INTEGER NOT NULL DEFAULT 0)',
  'CREATE INDEX IF NOT EXISTS team_push_sent_at ON team_push_sent (at)',
  'CREATE TABLE IF NOT EXISTS team_push_log (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, event TEXT NOT NULL, device TEXT, outcome TEXT NOT NULL, detail TEXT)',
  'CREATE TABLE IF NOT EXISTS team_push_prefs (device TEXT PRIMARY KEY, mute TEXT NOT NULL)',
];
