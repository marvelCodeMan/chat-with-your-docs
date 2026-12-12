import { spawnSync } from 'node:child_process';
import { stripVTControlCharacters } from 'node:util';

let input = '';
for await (const chunk of process.stdin) input += chunk;

const command = JSON.parse(input || '{}')?.tool_input?.command ?? '';
if (!/\bgit\s+(?:-c\s+\S+\s+)*commit\b/.test(command)) process.exit(0);

const run = spawnSync('pnpm test', {
  cwd: process.env.CLAUDE_PROJECT_DIR ?? process.cwd(),
  encoding: 'utf8',
  shell: true,
});
const output = stripVTControlCharacters(`${run.stdout ?? ''}${run.stderr ?? ''}`);
const tail = output.trimEnd().split('\n').slice(-25).join('\n');
const passed = run.status === 0;

console.log(
  JSON.stringify({
    systemMessage: `Post-commit pnpm test: ${passed ? 'passed' : 'FAILED'}`,
    hookSpecificOutput: {
      hookEventName: 'PostToolUse',
      additionalContext: `pnpm test on the committed tree ${passed ? 'passed' : 'FAILED (fix before new work)'}:\n${tail}`,
    },
  }),
);
