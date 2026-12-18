-- Debounce state for staff notifications about inbound student messages.
--
-- Mirrors message_notifications (which debounces student-facing alerts):
-- one row per (conversation, user): the last time we emailed that staff
-- member about that conversation. The notify path skips a recipient if the
-- row is younger than the debounce window (10 minutes), so a chat burst
-- sends at most one notification per window.

CREATE TABLE IF NOT EXISTS message_staff_notifications (
  conversation_id uuid        NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  user_id         uuid        NOT NULL REFERENCES auth.users(id)    ON DELETE CASCADE,
  last_notified_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (conversation_id, user_id)
);
