// @vitest-environment node
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const eslintBin = fileURLToPath(
  new URL('../../node_modules/eslint/bin/eslint.js', import.meta.url),
);

describe('web lint rules', () => {
  it('rejects dangerouslySetInnerHTML (W3)', () => {
    const run = spawnSync(
      process.execPath,
      [eslintBin, '--format', 'json', '--stdin', '--stdin-filename', 'apps/web/app/probe.tsx'],
      {
        cwd: repoRoot,
        encoding: 'utf8',
        input:
          'export function X({ html }: { html: string }) {\n  return <div dangerouslySetInnerHTML={{ __html: html }} />;\n}\n',
      },
    );
    const [result] = JSON.parse(run.stdout) as { messages: { ruleId: string | null }[] }[];
    expect(run.status).toBe(1);
    expect(result?.messages.map((m) => m.ruleId)).toContain('react/no-danger');
  }, 30_000);
});
