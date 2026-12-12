import type { Router } from 'express';
import { createApp } from '../../src/app';
import { config, type Config } from '../../src/config';

export function testApp(
  overrides: Partial<Config> = {},
  mountExtra?: (api: Router) => void,
): ReturnType<typeof createApp> {
  return createApp({ config: { ...config, ...overrides }, ...(mountExtra ? { mountExtra } : {}) });
}
