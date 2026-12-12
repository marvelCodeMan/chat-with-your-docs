import type { Router } from 'express';
import { createApp, type AppDeps } from '../../src/app';
import { config, type Config } from '../../src/config';
import { FakeEmbedder } from '../../src/providers/embedding/fake';
import { FakeLlm } from '../../src/providers/llm/fake';

export function testApp(
  overrides: Partial<Config> = {},
  options: { mountExtra?: (api: Router) => void; providers?: Partial<AppDeps['providers']> } = {},
): ReturnType<typeof createApp> {
  const { mountExtra, providers } = options;
  return createApp({
    config: { ...config, ...overrides },
    providers: { embedder: new FakeEmbedder(), llm: new FakeLlm(), ...providers },
    ...(mountExtra ? { mountExtra } : {}),
  });
}
