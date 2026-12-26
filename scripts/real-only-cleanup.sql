-- Avenue Tissu · real records only (branch make-it-real, plan Part B). Deletes the team's own test rows from D1 so the
-- back office lists real records only.
--
-- APPLIED on 18 Dec 2026 at 22:57 UTC by the go-live session, after its backup of 22:51:41 UTC
-- (D:/.tmp/golive/d1-before-cleanup.sql: move it to D:/projects/linore-private-media/backups/, a temp folder is no place
-- for the only copy). Rows deleted: chat_care 15, chats 184, visit_events 412, city_counts 18, workshop_staff 2,
-- workshop_screens 4, workshop_pairs 9, workshop_tries 12. DO NOT RUN IT AGAIN: every statement below is now bounded to the
-- rows of that day (a date, or the test predicate P), so a second run deletes nothing new, but there is no reason to run it.
--
-- How it was run, for the record (any later cleanup follows the same order):
--   1) Backup first, on D:   npx wrangler d1 export linore-demo-chats --remote --output=D:/projects/linore-private-media/backups/<name>.sql
--   2) Preview (read-only)   npx wrangler d1 execute linore-demo-chats --remote --file=scripts/real-only-cleanup-preview.sql
--      Stop if a count differs from the « expect » below. Every « guard » must be 0.
--   3) The cleanup           npx wrangler d1 execute linore-demo-chats --remote --file=scripts/real-only-cleanup.sql
--
-- Kept (plan B8): demo_removals, owner_sessions, shop_settings, delivery_config, delivery_prices, apparel_* (the archived
-- draft too), price_log and price_history (the real fabrics' price records), sewing_base, ai_budget, crm_state.
-- Nothing here touches an order, a payment, an invoice, a review or a price.
--
-- P, the shared test predicate (a « [TEST] » chat, or a session id that is not a visitor's id from the shop):
--   (q LIKE '[TEST]%' OR NOT (length(sid)=18 AND substr(sid,9,1)='-' AND substr(sid,14,1)='-' AND substr(sid,15,1)='4'))

-- B1. Test chats (141 « [TEST] » + 43 with sids that are not visitor ids). First their care flags, only for sessions that
-- have no real chat; then the chats. Deleted 15, then 184. 16 chats stay (owner item C8, B9 below).
DELETE FROM chat_care
  WHERE sid IN (SELECT sid FROM chats WHERE (q LIKE '[TEST]%' OR NOT (length(sid)=18 AND substr(sid,9,1)='-' AND substr(sid,14,1)='-' AND substr(sid,15,1)='4')))
    AND sid NOT IN (SELECT sid FROM chats WHERE NOT (q LIKE '[TEST]%' OR NOT (length(sid)=18 AND substr(sid,9,1)='-' AND substr(sid,14,1)='-' AND substr(sid,15,1)='4')));
DELETE FROM chats
  WHERE (q LIKE '[TEST]%' OR NOT (length(sid)=18 AND substr(sid,9,1)='-' AND substr(sid,14,1)='-' AND substr(sid,15,1)='4'));

-- B2. The team's own visits, chosen by country (Pakistan, where the team works; the shop sells in Europe), up to the backup's
-- time. Deleted 412 rows in 68 sessions: Lahore 61 sessions (391 rows), where the team works, and 7 sessions that nothing ties
-- to the team: Islamabad 5 (11 rows, 4-11 Dec), Gujranwala 1 (9 rows, 10 Dec), Karachi 1 (1 row, 13 Dec). Whether those 7
-- were the team's is the owner's call; R1 below puts them back from the backup.
DELETE FROM visit_events WHERE country = 'PK' AND at <= '2026-12-18T22:51:41Z';

-- B3. The team's per-city counters up to that day. Deleted 18 rows (75 visits): Lahore 13 rows (69 visits), and Islamabad
-- 3 rows (4 visits), Gujranwala 1, Karachi 1, the counters of B2's 7 sessions (R1 puts them back with them).
DELETE FROM city_counts WHERE country = 'PK' AND day <= '2026-12-18';

-- B4. Not needed, and no longer part of this cleanup: Admin › Team never lists a revoked staff code, so deleting the 2
-- revoked on 3 Dec removed nothing from the back office, only their access record. The go-live run
-- deleted them (the statement was: DELETE FROM workshop_staff WHERE revoked_at IS NOT NULL); R2 puts them back.
-- The active staff code is owner item C9 (Admin › Team › Revoke, not SQL).

-- B5. TV links made for tests on 3-4 Dec and revoked: Admin › Team lists revoked links, so these 4 were on the Team page.
-- Deleted 4; their record is in the backup (R2 puts them back if the owner wants the history shown). The active link is
-- owner item C10.
DELETE FROM workshop_screens WHERE revoked_at IS NOT NULL AND created_at < '2026-12-05';

-- B6. Pairing leftovers from 30 Nov to 4 Dec (each row holds an IP address). Deleted 9, then 12.
DELETE FROM workshop_pairs WHERE token IS NULL AND created_at < '2026-12-05';
DELETE FROM workshop_tries WHERE at < '2026-12-05';

-- B7. Nothing to delete: workshop_orders, shipments, print_jobs, reviews and review_samples were already empty (the
-- preview's guards). There are no invoices or payments tables yet.

-- Owner-gated: run ONLY after the owner's yes (plan Part C).
-- B9 (C8: the 16 chats left after B1, written by the team while no order existed). Expect 1, then 16.
-- DELETE FROM chat_care WHERE sid IN (SELECT sid FROM chats WHERE id IN (20,21,22,23,26,28,29,31,32,33,34,35,71,72,109,220));
-- DELETE FROM chats WHERE id IN (20,21,22,23,26,28,29,31,32,33,34,35,71,72,109,220);
-- B10 (C11: French visits from the owners' or the team's own devices, once the owner names them):
-- DELETE FROM visit_events WHERE sid IN ('<a session id the owner names>');
--
-- R1 (owner's call: the 7 Pakistani sessions outside Lahore were not the team's). From the backup, with INSERT OR IGNORE so
-- nothing still there is touched (one INSERT per line in a wrangler export; country and city are side by side):
--   grep -E '^INSERT INTO "(visit_events|city_counts)"' <backup> | grep -E "'PK','(Islamabad|Gujranwala|Karachi)'" | sed 's/^INSERT INTO/INSERT OR IGNORE INTO/' > D:/.tmp/restore-pk.sql
--   npx wrangler d1 execute linore-demo-chats --remote --file=D:/.tmp/restore-pk.sql   (expect 21 + 5 rows; then delete the file)
-- R2 (owner's call: keep the access record of the revoked staff codes and TV links):
--   grep -E '^INSERT INTO "(workshop_staff|workshop_screens)"' <backup> | sed 's/^INSERT INTO/INSERT OR IGNORE INTO/' > D:/.tmp/restore-team.sql
--   npx wrangler d1 execute linore-demo-chats --remote --file=D:/.tmp/restore-team.sql   (expect 2 + 4 rows; then delete the file)
