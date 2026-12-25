import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { project, ruleIds, runSkill } from './helpers.mjs';

// The code to detect is kept in strings so that the scanners don't flag this file itself.
describe('code-review', () => {
  it('detects problematic code and exits with code 1 if there is a High finding', (t) => {
    const cwd = project(t, {
      'src/bad.js': [
        "const apiKey = 'sk_live_" + "4f9a8b7c6d5e4f3a2b1c';",
        'var old = 1;',
        'if (old == 2) debugger;',
        'try { run(); } catch (e) {}',
        'items.forEach(async (item) => { await save(item); });',
      ].join('\n'),
    });
    const result = runSkill('code-review/review', ['src'], cwd);
    assert.deepEqual(ruleIds(result.stdout), ['CR003', 'CR005', 'CR006', 'CR007', 'CR008', 'CR009']);
    assert.equal(result.status, 1);
  });

  it('exits with code 0 for clean code', (t) => {
    const cwd = project(t, { 'src/ok.js': 'export const add = (a, b) => a + b;\nif (add(1, 2) == null) throw new Error("x");\n' });
    const result = runSkill('code-review/review', ['src'], cwd);
    assert.deepEqual(ruleIds(result.stdout), []);
    assert.equal(result.status, 0);
  });

  it('exits with code 2 and no stack trace for a missing path', (t) => {
    const result = runSkill('code-review/review', ['missing.js'], project(t, {}));
    assert.equal(result.status, 2);
    assert.doesNotMatch(result.stderr, /\n\s+at /);
  });
});

describe('security-check', () => {
  it('detects shell execution, SQL built from strings and eval', (t) => {
    const cwd = project(t, {
      'app.js': [
        "import { exec } from 'node:child_process';",
        'exec(`convert ${req.query.name}`);',
        'db.query(`SELECT id FROM users WHERE name = ${name}`);',
        'eval(input);',
      ].join('\n'),
    });
    const result = runSkill('security-check/security-check', ['.'], cwd);
    assert.deepEqual(ruleIds(result.stdout), ['SC001', 'SC002', 'SC003']);
    assert.equal(result.status, 1);
  });

  it('does not mistake methods named exec or RegExp exec for shell execution', (t) => {
    const cwd = project(t, {
      'command.js': 'class Command {\n  async exec (args) { return this.run(args); }\n}\nnew Command().exec(list);\n',
      'mixed.js': "import { execFile } from 'node:child_process';\nclass Job {\n  async exec (args) { return execFile('ls', args); }\n}\n",
    });
    const result = runSkill('security-check/security-check', ['.'], cwd);
    assert.doesNotMatch(result.stdout, /SC003/);
    assert.equal(result.status, 0);
  });
});

describe('perf-review', () => {
  it('detects queries inside loops but not bulk fetches', (t) => {
    const cwd = project(t, {
      'bad.js': 'export async function f(ids) {\n  for (const id of ids) {\n    await prisma.user.findUnique({ where: { id } });\n  }\n}\n',
      'good.js': 'export async function g(ids) {\n  return prisma.user.findMany({ where: { id: { in: ids } } });\n}\n',
    });
    const { stdout } = runSkill('perf-review/perf-review', ['.'], cwd);
    assert.match(stdout, /bad\.js:3.*PR001/);
    assert.doesNotMatch(stdout, /good\.js/);
  });
});

describe('naming-review', () => {
  it('reports only convention violations', (t) => {
    const cwd = project(t, {
      'a.jsx': [
        "const Base = require('./base.js');",
        'const MAX_ITEMS = 3;',
        'export function Button() { return <b />; }',
        'function load_user() {}',
        'class http_client {}',
      ].join('\n'),
    });
    const result = runSkill('naming-review/naming-review', ['.'], cwd);
    assert.match(result.stdout, /`load_user`.*`loadUser`/);
    assert.match(result.stdout, /`http_client`.*`HttpClient`/);
    assert.doesNotMatch(result.stdout, /Base|MAX_ITEMS|Button/);
    assert.equal(result.status, 1);
  });
});

describe('sql-optimize', () => {
  it('reports SQL embedded in JavaScript with its original line number', (t) => {
    const cwd = project(t, { 'repo.js': "\nexport const q = `SELECT id FROM users\n  WHERE name LIKE '%abc'`;\n" });
    const { stdout } = runSkill('sql-optimize/sql-optimize', ['repo.js'], cwd);
    assert.match(stdout, /repo\.js:2/);
    assert.ok(ruleIds(stdout).length > 0);
  });
});
