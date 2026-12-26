-- Avenue Tissu · real records only: the PREVIEW of scripts/real-only-cleanup.sql (read-only, one SELECT).
-- Each column counts the rows the cleanup would delete, or a guard that must already be 0. The cleanup was APPLIED on
-- 18 Dec 2026 (22:57 UTC, backup of 22:51:41 UTC): every count is now 0 except the owner-gated B9, and the « expect » in a
-- column's name is what it found that day. The cut-offs are the cleanup's own (tests/real-only.test.ts checks they agree).
--
--   npx wrangler d1 execute linore-demo-chats --remote --file=scripts/real-only-cleanup-preview.sql
--
-- P, the shared test predicate (a « [TEST] » chat, or a session id that is not a visitor's id from the shop):
--   (q LIKE '[TEST]%' OR NOT (length(sid)=18 AND substr(sid,9,1)='-' AND substr(sid,14,1)='-' AND substr(sid,15,1)='4'))
SELECT
  (SELECT COUNT(*) FROM chats
    WHERE (q LIKE '[TEST]%' OR NOT (length(sid)=18 AND substr(sid,9,1)='-' AND substr(sid,14,1)='-' AND substr(sid,15,1)='4'))) AS b1_chats_expect_184,
  (SELECT COUNT(*) FROM chat_care
    WHERE sid IN (SELECT sid FROM chats WHERE (q LIKE '[TEST]%' OR NOT (length(sid)=18 AND substr(sid,9,1)='-' AND substr(sid,14,1)='-' AND substr(sid,15,1)='4')))
      AND sid NOT IN (SELECT sid FROM chats WHERE NOT (q LIKE '[TEST]%' OR NOT (length(sid)=18 AND substr(sid,9,1)='-' AND substr(sid,14,1)='-' AND substr(sid,15,1)='4')))) AS b1_chat_care_expect_15,
  (SELECT COUNT(*) FROM chat_replies) AS b1_guard_chat_replies_0,
  (SELECT COUNT(*) FROM lead_links) AS b1_guard_lead_links_0,
  (SELECT COUNT(*) FROM visit_events WHERE country = 'PK' AND at <= '2026-12-18T22:51:41Z') AS b2_visit_events_pk_expect_412,
  (SELECT COUNT(*) FROM city_counts WHERE country = 'PK' AND day <= '2026-12-18') AS b3_city_counts_pk_expect_18,
  (SELECT COUNT(*) FROM workshop_screens WHERE revoked_at IS NOT NULL AND created_at < '2026-12-05') AS b5_screens_revoked_expect_4,
  (SELECT COUNT(*) FROM workshop_pairs WHERE token IS NULL AND created_at < '2026-12-05') AS b6_pairs_expect_9,
  (SELECT COUNT(*) FROM workshop_tries WHERE at < '2026-12-05') AS b6_tries_expect_12,
  (SELECT COUNT(*) FROM workshop_orders) AS b7_guard_workshop_orders_0,
  (SELECT COUNT(*) FROM shipments) AS b7_guard_shipments_0,
  (SELECT COUNT(*) FROM print_jobs) AS b7_guard_print_jobs_0,
  (SELECT COUNT(*) FROM reviews) AS b7_guard_reviews_0,
  (SELECT COUNT(*) FROM review_samples) AS b7_guard_review_samples_0,
  (SELECT COUNT(*) FROM chat_care WHERE sid IN (SELECT sid FROM chats WHERE id IN (20,21,22,23,26,28,29,31,32,33,34,35,71,72,109,220))) AS b9_owner_gated_chat_care_expect_1,
  (SELECT COUNT(*) FROM chats WHERE id IN (20,21,22,23,26,28,29,31,32,33,34,35,71,72,109,220)) AS b9_owner_gated_chats_expect_16;
