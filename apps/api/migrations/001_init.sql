CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email         text NOT NULL UNIQUE
                CHECK (email = lower(btrim(email)) AND length(email) BETWEEN 3 AND 254),
  password_hash text NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE documents (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  title             text NOT NULL CHECK (length(title) BETWEEN 1 AND 255),
  active_version_id uuid,
  created_at        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, user_id)
);
CREATE INDEX documents_user_created_idx ON documents (user_id, created_at DESC);

CREATE TABLE document_versions (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id         uuid NOT NULL,
  user_id             uuid NOT NULL,
  version_no          int  NOT NULL CHECK (version_no >= 1),
  filename            text NOT NULL CHECK (length(filename) BETWEEN 1 AND 255),
  source_type         text NOT NULL CHECK (source_type IN ('pdf', 'txt', 'md')),
  size_bytes          int  NOT NULL CHECK (size_bytes > 0),
  status              text NOT NULL DEFAULT 'processing'
                      CHECK (status IN ('processing', 'ready', 'failed')),
  failure_reason      text,
  page_count          int  CHECK (page_count >= 1),
  summary             text,
  suggested_questions text[] NOT NULL DEFAULT '{}',
  created_at          timestamptz NOT NULL DEFAULT now(),
  completed_at        timestamptz,
  UNIQUE (id, user_id),
  UNIQUE (id, document_id),
  UNIQUE (document_id, version_no),
  FOREIGN KEY (document_id, user_id) REFERENCES documents (id, user_id) ON DELETE CASCADE,
  CHECK ((status = 'failed') = (failure_reason IS NOT NULL))
);
CREATE UNIQUE INDEX document_versions_one_processing_idx
  ON document_versions (document_id) WHERE status = 'processing';

ALTER TABLE documents
  ADD CONSTRAINT documents_active_version_fk
  FOREIGN KEY (active_version_id, id) REFERENCES document_versions (id, document_id);

CREATE TABLE chunks (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  version_id  uuid NOT NULL,
  user_id     uuid NOT NULL,
  ordinal     int  NOT NULL CHECK (ordinal >= 0),
  page        int  CHECK (page >= 1),
  content     text NOT NULL CHECK (length(content) > 0),
  token_count int  NOT NULL CHECK (token_count > 0),
  embedding   vector(384) NOT NULL,
  tsv         tsvector GENERATED ALWAYS AS (to_tsvector('english', content)) STORED,
  UNIQUE (version_id, ordinal),
  FOREIGN KEY (version_id, user_id) REFERENCES document_versions (id, user_id) ON DELETE CASCADE
);
CREATE INDEX chunks_tsv_idx ON chunks USING gin (tsv);

CREATE TABLE chat_turns (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  question     text NOT NULL CHECK (length(question) > 0),
  search_query text,
  answer       text NOT NULL,
  outcome      text NOT NULL CHECK (outcome IN ('answered', 'abstained')),
  created_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, user_id)
);
CREATE INDEX chat_turns_user_created_idx ON chat_turns (user_id, created_at DESC);

CREATE TABLE citations (
  turn_id     uuid NOT NULL,
  ordinal     smallint NOT NULL CHECK (ordinal >= 1),
  user_id     uuid NOT NULL,
  document_id uuid NOT NULL,
  version_id  uuid NOT NULL,
  page        int  CHECK (page >= 1),
  snippet     text NOT NULL CHECK (length(snippet) > 0),
  PRIMARY KEY (turn_id, ordinal),
  FOREIGN KEY (turn_id, user_id)        REFERENCES chat_turns (id, user_id)          ON DELETE CASCADE,
  FOREIGN KEY (document_id, user_id)    REFERENCES documents (id, user_id)           ON DELETE CASCADE,
  FOREIGN KEY (version_id, document_id) REFERENCES document_versions (id, document_id) ON DELETE CASCADE
);
CREATE INDEX citations_document_idx ON citations (document_id);
CREATE INDEX citations_version_idx ON citations (version_id);
