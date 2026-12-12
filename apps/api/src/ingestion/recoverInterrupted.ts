import { logger } from '../lib/logger';
import { failAllProcessing } from '../repositories/versionsRepo';
import { failureText } from './failures';

export async function recoverInterrupted(limits: { maxPdfPages: number }): Promise<number> {
  const count = await failAllProcessing(failureText('INTERRUPTED', limits));
  logger.info('interrupted ingestion recovered', { count });
  return count;
}
