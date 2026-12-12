import type { HealthResponse } from '@chat/shared';
import { pingDatabase } from '../repositories/healthRepo';

export async function checkHealth(): Promise<HealthResponse> {
  return (await pingDatabase()) ? { status: 'ok', db: 'ok' } : { status: 'degraded', db: 'down' };
}
