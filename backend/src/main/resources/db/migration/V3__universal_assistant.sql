ALTER TABLE conversations
    ADD COLUMN IF NOT EXISTS mode VARCHAR(20) NOT NULL DEFAULT 'GENERAL';

CREATE INDEX IF NOT EXISTS idx_conversations_user_mode ON conversations(user_id, mode);
