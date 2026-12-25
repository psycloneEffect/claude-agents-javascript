# Subagent setup for solo JavaScript / TypeScript development

A set of definitions that lets you stay the orchestrator and delegate the actual work to seven subagents. Installation is covered in [README.md](./README.md); this document explains the design and how to work with it.

## The seven roles and their models

| Agent | Role | May write to | Skills | Model (effort) |
| --- | --- | --- | --- | --- |
| `librarian` | Library selection, API research, version compatibility | Its memory only | — | sonnet (medium) |
| `implementer` | Implementation | Everything except tests | `refactor` | sonnet (medium) |
| `test-author` | Writing tests | Test files only | `test-gen` `edge-case-finder` `e2e-scenario` | sonnet (medium) |
| `test-runner` | Running tests and summarizing failures | Nothing | — | haiku |
| `debugger` | Root-cause analysis and minimal fixes | Anything | — | sonnet (high) |
| `reviewer` | Read-only review | Its memory only | `code-review` `security-check` `perf-review` `naming-review` | sonnet (high) |
| `documenter` | JSDoc / README / CHANGELOG | Documentation | `doc-gen` `readme-update` `changelog-writer` `api-doc` | sonnet (low) |

The settings are deliberate. **Roles where judgment decides the outcome (debugger, reviewer) get high effort, roles with well-defined steps (implementer, test-author) get medium, and the role that only summarizes output (test-runner) gets haiku.** The main session is meant to run on Opus, and that is where you direct the work. To change models, see "Models and cost" in the README.

## Separating write access is the core of the design

What matters most here is not the division of roles itself but **who may write where**.

- `implementer` can't touch tests → no rewriting a test to make it pass
- `test-author` can't touch the implementation → no bending a test to fit the implementation
- `reviewer` and `test-runner` are read-only through `disallowedTools: Write, Edit` → findings and fixes don't get mixed up

Give everything to a single agent and these quietly blur. Splitting them means every decision that needs judgment comes back to you. That is what being the orchestrator means.

The first two are promises made in the prompt; the last is a tool restriction. They are not equally strong.

### What counts as a test file

JavaScript projects often keep tests next to the implementation, so directories alone don't tell them apart. These definitions treat the following as test files:

- Anything under `tests/`, `test/`, `__tests__/` or `e2e/`
- `*.test.*` and `*.spec.*`

## One development cycle

```text
1. You: decide what to build (don't delegate this)
   ↓ if needed
2. @agent-librarian Compare HTTP clients for this use case. Check whether the built-in fetch is enough.
   ↓ you choose what to adopt
3. Settle the approach in plan mode (Shift+Tab)
   ↓ you approve the plan
4. @agent-implementer Implement the plan I approved.
   ↓
5. @agent-test-author Write tests for the new feature.
   ↓
6. @agent-test-runner Run the tests.
   ↓ if something fails
7. @agent-debugger Fix this failure. → back to 6
   ↓ once everything passes
8. @agent-reviewer Review these changes.
   ↓ you decide which findings to act on
9. @agent-documenter Update the JSDoc and README.
   ↓
10. /commit-msg → you commit
```

New dependencies are decided in step 2, and you approve the `npm install`. `implementer` is told not to add dependencies on its own.

## Agents or skills

| | Agent | Skill |
| --- | --- | --- |
| What it is | A worker with its own context | Instructions plus helper scripts |
| How to call it | `@agent-reviewer` | `/code-review` |
| Good for | Long output, restricted write access, parallel work | Getting a fixed procedure done in the current conversation |

Skills listed under `skills:` in an agent are loaded when that agent starts. `reviewer`, for example, has the instructions of the four review skills from the beginning.

Scripts catch what can be decided mechanically (empty `catch` blocks, `var`, database calls inside loops, and so on), and Claude makes the calls that need context. Script results are leads, not conclusions.

## Building up knowledge

There are three places that grow over time.

| Location | What goes there | Who writes it |
| --- | --- | --- |
| `.claude/agent-memory/` | Review trends; libraries adopted or rejected, and why | `reviewer` and `librarian` |
| `.claude/skills/code-review/checklist.md` | Findings raised repeatedly, turned into conventions | You (Claude proposes) |
| `.claude/skills/deploy-checklist/incidents.md` | Past incidents and what to check | You (Claude proposes) |

## Enforcing constraints mechanically

Instructions such as "don't touch the tests" are not guarantees. To enforce one, use a `PreToolUse` hook that blocks writes to the target paths with exit code 2.

`.claude/hooks/deny-tests.mjs`:

```js
import { readFileSync } from 'node:fs';
import { relative } from 'node:path';

const { cwd, tool_input: input } = JSON.parse(readFileSync(0, 'utf8'));
const path = relative(cwd, input.file_path ?? '').replaceAll('\\', '/');

if (/(^|\/)(tests?|__tests__|e2e)\/|\.(test|spec)\.[cm]?[jt]sx?$/.test(path)) {
  console.error(`Test files cannot be edited: ${path}`);
  process.exit(2);
}
```

Add this to the front matter of `implementer.md`:

```yaml
hooks:
  PreToolUse:
    - matcher: "Edit|Write"
      hooks:
        - type: command
          command: node "$CLAUDE_PROJECT_DIR/.claude/hooks/deny-tests.mjs"
```

This stops only `Edit` and `Write`; it doesn't prevent writes through Bash. Start without hooks, and add them only for roles that have actually overstepped.

## Deliberately left out

- **planner**: the built-in Plan subagent and plan mode are enough. Deciding the approach is the part you should keep, and a dedicated agent would delegate too much
- **explorer**: the built-in Explore searches the codebase. `librarian` focuses on external libraries to avoid overlapping with it
- **Framework-specific agents**: there are no separate agents for React, Next.js and so on. Write the differences in `CLAUDE.md` and every agent picks them up
