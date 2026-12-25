import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const skillsRoot = fileURLToPath(new URL('../.claude/skills/', import.meta.url));

/** Runs a helper script. script looks like 'code-review/review'. */
export function runSkill(script, args = [], cwd = undefined) {
  const [skill, name] = script.split('/');
  const file = join(skillsRoot, skill, 'scripts', `${name}.mjs`);
  return spawnSync(process.execPath, [file, ...args], { cwd, encoding: 'utf8' });
}

/** Creates a temporary directory containing files (path → content) and removes it when the test ends. */
export function project(t, files) {
  const root = mkdtempSync(join(tmpdir(), 'claude-agents-javascript-'));
  t.after(() => rmSync(root, { recursive: true, force: true, maxRetries: 3 }));
  addFiles(root, files);
  return root;
}

export function addFiles(root, files) {
  for (const [path, content] of Object.entries(files)) {
    const file = join(root, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content, null, 2));
  }
}

export function git(root, ...args) {
  const identity = ['-c', 'user.name=test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', '-c', 'core.autocrlf=false'];
  return execFileSync('git', [...identity, ...args], { cwd: root, encoding: 'utf8', stdio: 'pipe' });
}

/** Returns the rule IDs (CR001, etc.) found in stdout, without duplicates and in ascending order. */
export const ruleIds = (stdout) => [...new Set(stdout.match(/\b(?:CR|SC|PR|TS|JS|SQ)\d{3}\b/g) ?? [])].sort();
