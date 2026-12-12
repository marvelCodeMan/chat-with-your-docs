import { spawnSync } from 'node:child_process';
import { stripVTControlCharacters } from 'node:util';

let input = '';
for await (const chunk of process.stdin) input += chunk;

const event = JSON.parse(input || '{}');
const command = event?.tool_input?.command ?? '';
if (!/\bgit\s+(?:-c\s+\S+\s+)*commit\b/.test(command)) process.exit(0);

const fallbackDir = process.env.CLAUDE_PROJECT_DIR ?? process.cwd();
// Test the tree that was committed: in a git worktree that is the command's repo, not the project dir.
const toplevel = spawnSync('git', ['rev-parse', '--show-toplevel'], {
  cwd: event?.cwd ?? fallbackDir,
  encoding: 'utf8',
});
const repoDir = toplevel.status === 0 ? toplevel.stdout.trim() : fallbackDir;

const run = spawnSync('pnpm test', {
  cwd: repoDir,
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
