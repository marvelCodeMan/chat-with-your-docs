import type pg from 'pg';
import { queryerFor } from '../db/queryer';

// One statement on purpose (01 M14): citations are the only link from a document to the turns that
// cited it, so the turn delete must read them from the same snapshot as the document delete.
export async function deleteWithCitingTurns(
  userId: string,
  documentId: string,
  client?: pg.PoolClient,
): Promise<string | null> {
  const { rows } = await queryerFor(client).query<{ id: string }>(
    `WITH citing_turns AS (
       DELETE FROM chat_turns t
        WHERE t.user_id = $1
          AND EXISTS (
            SELECT 1 FROM citations c
             WHERE c.turn_id = t.id AND c.user_id = $1 AND c.document_id = $2
          )
       RETURNING t.id
     )
     DELETE FROM documents
      WHERE id = $2 AND user_id = $1
     RETURNING id`,
    [userId, documentId],
  );
  return rows[0]?.id ?? null;
}
