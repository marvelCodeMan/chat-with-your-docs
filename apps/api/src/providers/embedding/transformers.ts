import { env, pipeline } from '@huggingface/transformers';
import { z } from 'zod';
import type { EmbeddingProvider } from './index';

export const EMBEDDING_MODEL = 'Xenova/bge-small-en-v1.5';
const DTYPE = 'q8';
const QUERY_INSTRUCTION = 'Represent this sentence for searching relevant passages: ';

const Vectors = z.array(z.array(z.number()));

function loadPipeline(options: { cache_dir?: string } = {}) {
  return pipeline('feature-extraction', EMBEDDING_MODEL, { dtype: DTYPE, ...options });
}

export async function downloadEmbeddingModel(cacheDir: string): Promise<void> {
  env.allowRemoteModels = true;
  const extractor = await loadPipeline({ cache_dir: cacheDir });
  await extractor.dispose();
}

// The download cache and the offline local-model layout are the same <dir>/<model id>/ tree. Offline
// loading must go through localModelPath: with remote models off, the tokenizer ignores cache_dir and
// silently loads as an empty object.
function useOfflineModels(cacheDir: string): void {
  env.allowRemoteModels = false;
  env.allowLocalModels = true;
  env.localModelPath = cacheDir.endsWith('/') ? cacheDir : `${cacheDir}/`;
}

export async function loadTransformersEmbedder({
  cacheDir,
}: {
  cacheDir: string;
}): Promise<EmbeddingProvider> {
  useOfflineModels(cacheDir);
  let extractor: Awaited<ReturnType<typeof loadPipeline>>;
  try {
    extractor = await loadPipeline();
  } catch {
    throw new Error(
      `Embedding model ${EMBEDDING_MODEL} is not in ${cacheDir}. Run \`pnpm --filter @chat/api fetch-model\` first.`,
    );
  }

  const embed = async (texts: string[]): Promise<number[][]> => {
    const output = await extractor(texts, { pooling: 'cls', normalize: true });
    return Vectors.parse(output.tolist());
  };
  const [probe] = await embed(['dimension check']);

  return {
    dim: probe?.length ?? 0,
    countTokens: (text) => extractor.tokenizer.tokenize(text).length,
    embedDocuments: (texts) => (texts.length === 0 ? Promise.resolve([]) : embed(texts)),
    embedQuery: async (text) => {
      const [vector] = await embed([QUERY_INSTRUCTION + text]);
      if (!vector) throw new Error('embedding model returned no vector');
      return vector;
    },
  };
}
