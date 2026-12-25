// pi's side of the rule that the recorded drives (playtests/human) are never deleted or changed. The rule
// itself is vibeview's scripts/guard.ts; Claude Code asks it through .claude/settings.json.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';

const GUARD = 'C:/Users/sebas/Desktop/vibeview/scripts/guard.ts';

export default function (pi: any) {
  pi.on('tool_call', (event: any, ctx: any) => {
    if (!['bash', 'write', 'edit'].includes(event.toolName) || !existsSync(GUARD)) return;
    const input = { command: event.input.command, file_path: event.input.path };
    const r = spawnSync('node', [GUARD, 'tool'], {
      input: JSON.stringify({ cwd: ctx.cwd, tool_input: input }),
      encoding: 'utf8',
      windowsHide: true,
      timeout: 15_000,
    });
    if (r.status === 2) return { block: true, reason: r.stderr.trim() };
  });
}
