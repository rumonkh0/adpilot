-- AdPilot Migration 0006_refresh_token_reuse_history
-- Tracks previously rotated refresh token hashes per session for cryptographic replay detection.

ALTER TABLE "auth_sessions"
  ADD COLUMN "previousRefreshHashes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

CREATE INDEX "auth_sessions_previousRefreshHashes_gin_idx"
  ON "auth_sessions" USING GIN ("previousRefreshHashes");
