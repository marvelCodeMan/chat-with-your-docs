import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { EvalQuestions, type EvalQuestion } from './scoring';

export function loadQuestions(): EvalQuestion[] {
  const file = fileURLToPath(new URL('./questions.json', import.meta.url));
  return EvalQuestions.parse(JSON.parse(readFileSync(file, 'utf8')));
}

export function writeResult(kind: 'retrieval' | 'answers', result: unknown): string {
  const date = new Date().toISOString().slice(0, 10);
  const file = fileURLToPath(new URL(`./results/${date}-${kind}.json`, import.meta.url));
  writeFileSync(file, `${JSON.stringify(result, null, 2)}\n`);
  return file;
}
