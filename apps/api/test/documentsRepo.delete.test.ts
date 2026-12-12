import { beforeEach, describe, expect, it } from 'vitest';
import { deleteWithCitingTurns } from '../src/repositories/documentsRepo';
import {
  existingIds,
  insertCitation,
  insertDocument,
  insertTurn,
  insertUser,
  insertVersion,
  rowCountsFor,
} from './helpers/fixtures';

let userA: string;
let userB: string;
let d1: string;
let d2: string;
let turns: { t1: string; t2: string; t3: string; t4: string; tB: string };

beforeEach(async () => {
  [userA, userB] = await Promise.all([insertUser('a@x.com'), insertUser('b@x.com')]);
  [d1, d2] = await Promise.all([insertDocument(userA, 'd1.pdf'), insertDocument(userA, 'd2.pdf')]);
  const [v1, v2] = await Promise.all([insertVersion(userA, d1), insertVersion(userA, d2)]);

  const [t1, t2, t3, t4] = await Promise.all([
    insertTurn(userA),
    insertTurn(userA),
    insertTurn(userA),
    insertTurn(userA, 'abstained'),
  ]);
  await insertCitation(t1, 1, userA, d1, v1);
  await insertCitation(t2, 1, userA, d1, v1);
  await insertCitation(t2, 2, userA, d2, v2);
  await insertCitation(t3, 1, userA, d2, v2);

  const docB = await insertDocument(userB);
  const versionB = await insertVersion(userB, docB);
  const tB = await insertTurn(userB);
  await insertCitation(tB, 1, userB, docB, versionB);

  turns = { t1, t2, t3, t4, tB };
});

describe('deleteWithCitingTurns (01 M14 delete-order guard, R6)', () => {
  it('deletes the document and every turn that cited it, citations included', async () => {
    const before = await rowCountsFor(userB);

    expect(await deleteWithCitingTurns(userA, d1)).toBe(d1);

    expect(await existingIds('documents', [d1, d2])).toEqual([d2]);
    const remaining = await existingIds('chat_turns', Object.values(turns));
    expect(remaining.sort()).toEqual([turns.t3, turns.t4, turns.tB].sort());
    expect((await rowCountsFor(userA)).citations).toBe(1);
    expect(await rowCountsFor(userB)).toEqual(before);
  });

  it("returns null and changes nothing when B deletes A's document", async () => {
    const [beforeA, beforeB] = await Promise.all([rowCountsFor(userA), rowCountsFor(userB)]);

    expect(await deleteWithCitingTurns(userB, d1)).toBeNull();

    expect(await rowCountsFor(userA)).toEqual(beforeA);
    expect(await rowCountsFor(userB)).toEqual(beforeB);
  });

  it('leaves every turn alone when no turn cites the document', async () => {
    const d3 = await insertDocument(userA, 'd3.pdf');
    const before = await rowCountsFor(userA);

    expect(await deleteWithCitingTurns(userA, d3)).toBe(d3);

    expect(await rowCountsFor(userA)).toEqual({ ...before, documents: before.documents - 1 });
  });
});
