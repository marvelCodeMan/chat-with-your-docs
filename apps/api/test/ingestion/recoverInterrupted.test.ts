import { describe, expect, it } from 'vitest';
import { failureText } from '../../src/ingestion/failures';
import { recoverInterrupted } from '../../src/ingestion/recoverInterrupted';
import { insertDocument, insertUser, insertVersion } from '../helpers/fixtures';
import { TEST_SETTINGS, versionOf } from '../helpers/ingestion';

describe('recoverInterrupted (I2)', () => {
  it('fails every processing version as INTERRUPTED and leaves others alone', async () => {
    const userId = await insertUser('recover@example.com');
    const processing = await insertVersion(userId, await insertDocument(userId), {
      status: 'processing',
    });
    const ready = await insertVersion(userId, await insertDocument(userId), { status: 'ready' });

    expect(await recoverInterrupted({ maxPdfPages: TEST_SETTINGS.maxPdfPages })).toBe(1);

    const failed = await versionOf(processing);
    expect(failed?.status).toBe('failed');
    expect(failed?.failureReason).toBe(
      failureText('INTERRUPTED', { maxPdfPages: TEST_SETTINGS.maxPdfPages }),
    );
    expect(failed?.completedAt).not.toBeNull();
    expect((await versionOf(ready))?.status).toBe('ready');
  });
});
