import { describe, expect, it } from 'vitest';
import { pool } from '../src/db/pool';
import { insertTurn } from '../src/repositories/chatRepo';
import { deleteDocument } from '../src/services/documentsService';
import { existingIds, insertDocument, insertUser, insertVersion } from './helpers/fixtures';

async function waitUntilBlockedOnLock(): Promise<void> {
  for (let attempt = 0; attempt < 200; attempt++) {
    const { rows } = await pool.query<{ blocked: boolean }>(
      `SELECT EXISTS (
         SELECT 1 FROM pg_stat_activity
          WHERE datname = current_database() AND wait_event_type = 'Lock'
       ) AS blocked`,
    );
    if (rows[0]?.blocked) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error('the delete never waited on the document lock');
}

describe('deleteDocument racing a chat answer (R6)', () => {
  it('also deletes a citing turn that commits while the delete waits for the document', async () => {
    const userId = await insertUser('race@x.com');
    const documentId = await insertDocument(userId);
    const versionId = await insertVersion(userId, documentId);

    const chat = await pool.connect();
    let turnId: string;
    try {
      await chat.query('BEGIN');
      turnId = await insertTurn(
        userId,
        { question: 'q?', searchQuery: null, answer: 'a [1]', outcome: 'answered' },
        [{ ordinal: 1, documentId, versionId, page: 1, snippet: 's' }],
        chat,
      );
      const deleting = deleteDocument(userId, documentId);
      await waitUntilBlockedOnLock();
      await chat.query('COMMIT');
      await deleting;
    } finally {
      chat.release();
    }

    expect(await existingIds('documents', [documentId])).toEqual([]);
    expect(await existingIds('chat_turns', [turnId])).toEqual([]);
  });
});
