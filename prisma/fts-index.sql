-- PostgreSQL GIN index for fast Full-Text Search on Note title + contentMd
CREATE INDEX IF NOT EXISTS idx_note_fts
ON "Note"
USING GIN (to_tsvector('simple', coalesce("title", '') || ' ' || coalesce("contentMd", '')));
