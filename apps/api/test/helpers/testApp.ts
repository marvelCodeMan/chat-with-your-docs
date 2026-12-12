import type { Router } from 'express';
import { createApp, type AppDeps } from '../../src/app';
import { config, type Config } from '../../src/config';
import { FakeEmbedder } from '../../src/providers/embedding/fake';
import { FakeLlm } from '../../src/providers/llm/fake';
import { recordingQueue } from './recordingQueue';

export function testApp(
  overrides: Partial<Config> = {},
  options: {
    mountExtra?: (api: Router) => void;
    providers?: Partial<AppDeps['providers']>;
    ingestion?: AppDeps['ingestion'];
  } = {},
): ReturnType<typeof createApp> {
  const { mountExtra, providers, ingestion } = options;
  return createApp({
    config: { ...config, ...overrides },
    providers: { embedder: new FakeEmbedder(), llm: new FakeLlm(), ...providers },
    ingestion: ingestion ?? recordingQueue(),
    ...(mountExtra ? { mountExtra } : {}),
  });
}
