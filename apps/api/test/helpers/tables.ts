// Child tables first: documents must go before document_versions (active_version_id is NO ACTION).
export const APP_TABLES: readonly string[] = [
  'citations',
  'chat_turns',
  'chunks',
  'documents',
  'document_versions',
  'users',
];
