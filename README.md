# claude-agents-javascript

Subagents and skills for [Claude Code](https://code.claude.com/docs), built for solo JavaScript / TypeScript development. Seven subagents split the work into roles (implementation, tests, review, documentation), so you can act as the orchestrator and only make the decisions.

This is a JavaScript / TypeScript rework of [claude-agents-python](https://github.com/psycloneEffect/claude-agents-python). This README covers installation. The design rationale and the day-to-day workflow are in [SETUP.md](./SETUP.md).

---

## Requirements

| Item | Details |
| --- | --- |
| Claude Code | Installed (the Code tab of the desktop app, or the CLI) |
| Authentication | A Claude subscription or `ANTHROPIC_API_KEY` |
| Node.js | 22 or later (used by the skills' helper scripts; no packages to install) |
| Target project | JavaScript or TypeScript. The review skills work best in a `git` repository |

Running several subagents in parallel uses noticeably more tokens. For regular use, a subscription makes the cost easier to predict.

---

## Installation

### 1. Copy the definitions

Copy the agents and skills into `.claude/` in your project.

```bash
cd /path/to/your-project
mkdir -p .claude/agents .claude/skills
cp /path/to/claude-agents-javascript/.claude/agents/*.md .claude/agents/
cp -r /path/to/claude-agents-javascript/.claude/skills/. .claude/skills/
```

`skills/_shared/` holds code that every helper script uses. If you copy only some skills, copy `_shared/` with them.

There is also a template for permission settings. **If you already have `.claude/settings.json`, don't overwrite it. Add the contents of `permissions` by hand.**

```bash
cp -n /path/to/claude-agents-javascript/.claude/settings.json .claude/settings.json
```

<details>
<summary>Installing for all projects (in your personal <code>~/.claude</code>)</summary>

If a file with the same name also exists in the project, the project's copy takes precedence. The skills call their scripts with paths relative to the project root (`node .claude/skills/...`), so rewrite the paths after copying.

```bash
mkdir -p ~/.claude/agents ~/.claude/skills
cp /path/to/claude-agents-javascript/.claude/agents/*.md ~/.claude/agents/
cp -r /path/to/claude-agents-javascript/.claude/skills/. ~/.claude/skills/
perl -pi -e 's#node \.claude/skills/#node ~/.claude/skills/#g' ~/.claude/skills/*/SKILL.md
```

To run the scripts without a confirmation prompt, add `"Bash(node ~/.claude/skills/*)"` to `permissions.allow` in `~/.claude/settings.json`.

The agents and skills have the same names as those in claude-agents-python. If you put both in `~/.claude`, whichever you copy last overwrites the other. To use both, install them per project.

</details>

### 2. Add CLAUDE.md

Put it at the project root. **This file is loaded into every subagent (except the built-in Explore and Plan), so keep shared conventions here.** If you already have a `CLAUDE.md`, copy over only the sections you need.

```bash
cp -n /path/to/claude-agents-javascript/CLAUDE.md.template ./CLAUDE.md
```

Then edit it to match your project (see [Adapting to your project](#adapting-to-your-project)).

### 3. Restart Claude Code

**You must restart if you just created the `agents` or `skills` directory.** Directories that didn't exist at startup aren't watched, so that session won't pick them up.

### 4. Check the setup

Make sure the helper scripts run:

```bash
node .claude/skills/dev-skills/scripts/skill-registry.mjs audit
```

Then start Claude Code in the project and type `@` in the input box. If `agent-librarian`, `agent-implementer` and so on appear in the suggestions, they have been picked up. Call one to confirm:

```text
@agent-test-runner Run the tests and tell me the result.
```

---

## Adapting to your project

Align the following with your project. Otherwise the agents will try to run commands that don't exist.

### 1. `scripts` in `package.json`

The agents run tools through npm scripts, not `npx`. Add any that are missing. The example below assumes **ESLint + Prettier + tsc + Vitest**; you still need to install and configure those tools.

```json
{
  "scripts": {
    "lint": "eslint .",
    "format": "prettier --write .",
    "typecheck": "tsc --noEmit",
    "test": "vitest run",
    "test:coverage": "vitest run --coverage"
  }
}
```

| Assumed | Replace with, if you use something else |
| --- | --- |
| ESLint + Prettier | Biome (`biome check .` / `biome format --write .`) |
| Vitest | Jest (`jest`), `node --test` |
| `tsc --noEmit` | `vue-tsc --noEmit`, `astro check`, etc. |

As long as the script names stay the same, you can swap the tools behind them without touching the agents.

Add `.claude/` to ESLint's `ignores` and to `.prettierignore`, so the helper scripts are not linted or reformatted as part of your project.

### 2. `CLAUDE.md`

Set the minimum Node.js version, module format, JavaScript or TypeScript, and directory layout to match your project.

### 3. Package managers other than npm

For pnpm, yarn or bun, update the commands in `CLAUDE.md` and the `npm ...` rules in `.claude/settings.json`. The agents pick commands from your lockfile, but the permission rules don't change on their own.

### Optional tuning

- **`.claude/skills/code-review/checklist.md`**: add your own conventions to §4 and §5. This has the biggest effect on review quality.
- **`.claude/skills/deploy-checklist/incidents.md`**: record past incidents, and they become pre-deploy checks (format described in that skill's `SKILL.md`).
- **`model:` in each agent**: lower it to save cost (see [Models and cost](#models-and-cost)).

---

## Bundled permission settings

`.claude/settings.json` contains the following.

| Handling | Applies to |
| --- | --- |
| Run without asking | npm scripts for tests, lint, formatting and type checks; the skills' helper scripts |
| Ask every time | Adding, removing or updating packages; `npx` |
| Deny | Reading real `.env` files, global installs, `npm publish` |

Don't add `"Bash(node:*)"` to `ask`. `ask` is evaluated before `allow`, so every skill run would ask for confirmation.

The `env-check` skill does read `.env` files, but its script prints only key names, never values.

---

## Models and cost

| Agent | Model | Effort | Why |
| --- | --- | --- | --- |
| `debugger` / `reviewer` | sonnet | high | Judgment quality decides the outcome |
| `implementer` / `test-author` / `librarian` | sonnet | medium | The steps are well defined |
| `documenter` | sonnet | low | It transcribes facts from the code |
| `test-runner` | haiku | default | It only summarizes output |

To get better results from `debugger` and `reviewer`, change `model:` to `opus` in those two.

To change the model for all subagents at once, use `~/.claude/settings.json`:

```json
{
  "env": {
    "CLAUDE_CODE_SUBAGENT_MODEL": "sonnet",
    "CLAUDE_CODE_SUBAGENT_MODEL_FORCE": "1"
  }
}
```

With `FORCE` set, the `model:` in each definition is ignored and overridden. Leave `FORCE` out to keep the settings in the definitions.

---

## Usage

### Agents

As the orchestrator, name the agent you want with `@`. If you only mention an agent in plain language, Claude decides whether to delegate, and it's no longer clear who is in charge.

```text
@agent-implementer Implement the plan I approved.
@agent-reviewer Review these changes.
```

Independent work can run in parallel:

```text
Investigate the auth, database and API modules in parallel, one subagent each.
```

The full cycle is described under "One development cycle" in [SETUP.md](./SETUP.md).

### Skills

Call a skill directly with `/skill-name`. If you're not sure which to use, ask `/dev-skills`: it picks the right skill or runs several in sequence.

```text
/code-review src/cart.js
/dev-skills run the full pre-PR check
```

| Category | Skills |
| --- | --- |
| Review | `code-review` `security-check` `perf-review` `naming-review` |
| Testing | `test-gen` `edge-case-finder` `e2e-scenario` |
| Documentation | `doc-gen` `readme-update` `changelog-writer` `api-doc` |
| Refactoring | `refactor` `type-strengthen` `sql-optimize` |
| Deployment and operations | `deploy-checklist` `rollback-guide` `env-check` |
| Project management | `commit-msg` `pr-description` `task-breakdown` |
| Hub | `dev-skills` |

The helper scripts also work on their own. Run any of them with `--help` for usage.

```bash
node .claude/skills/code-review/scripts/review.mjs src
```

The scripts use a lightweight, dependency-free scanner, not a full parser. Expect false positives and misses; Claude makes the final call after reading the code.

---

## Troubleshooting

**Agents don't appear when typing `@`**
This happens right after creating the `agents` directory. Restart Claude Code. Also check that the files are in the right place and that the front matter is closed with `---`.

**A skill fails with `Cannot find module`**
If the message is `Cannot find module '.../_shared/cli.mjs'`, `skills/_shared/` wasn't copied. If the script itself is missing, Claude Code was started outside the project root, or you installed into `~/.claude` without rewriting the paths.

**Every skill run asks for confirmation**
Check that `allow` in `.claude/settings.json` contains `Bash(node .claude/skills/*)`, and that `ask` has no rule covering all of `node`.

**Work isn't delegated to the agent you expected**
Claude decides from the `description`. State specifically when to use the agent, and add wording such as "Use proactively when ..." for agents you want used often. To be certain, name the agent with `@`.

**The test run never finishes**
`scripts.test` runs in watch mode. Use `vitest run` for Vitest, or drop `--watch` for Jest.

**A subagent edited files it was told not to touch**
Instructions such as "don't touch the tests" are promises made in the prompt, not guarantees. To enforce them, see "Enforcing constraints mechanically" in [SETUP.md](./SETUP.md). Start without hooks, and add them only for roles that have actually overstepped.

**Token usage is higher than expected**
Subagent reports are returned to the main conversation, so running many agents that return detailed reports uses up the context you meant to save. Limit parallel runs to independent research, and to a few agents at a time.

**A subagent doesn't know the context**
Subagents don't inherit the conversation; they start with a clean context. Spell out what they need in your request, or put lasting context in `CLAUDE.md`.

---

## Building up project knowledge

`reviewer` and `librarian` are set to `memory: project`. What they learn is kept in `.claude/agent-memory/<agent-name>/` and used across conversations. Commit the folder to carry it across machines.

```bash
git add .claude/agent-memory
```

Asking them explicitly at the end of a piece of work helps it build up faster:

```text
@agent-reviewer Record the project-specific patterns you found in your memory.
```

---

## Uninstalling

For a project install. Agents and skills you added yourself are left in place.

```bash
rm .claude/agents/{librarian,implementer,test-author,test-runner,debugger,reviewer,documenter}.md
rm -r .claude/skills/{_shared,dev-skills,code-review,security-check,perf-review,naming-review,test-gen,edge-case-finder,e2e-scenario,doc-gen,readme-update,changelog-writer,api-doc,refactor,type-strengthen,sql-optimize,deploy-checklist,rollback-guide,env-check,commit-msg,pr-description,task-breakdown}
```

This also deletes anything you added to `checklist.md` or `incidents.md`. Remove `.claude/settings.json`, `CLAUDE.md` and `.claude/agent-memory/` separately if you no longer need them.

---

## Repository layout

```text
claude-agents-javascript/
├── README.md              This file (installation)
├── SETUP.md               Design rationale and workflow
├── CLAUDE.md.template     Template for project conventions
├── package.json           Tests for this repository only (don't copy)
├── test/                  Tests for the helper scripts (don't copy)
└── .claude/
    ├── settings.json      Template for permission settings
    ├── agents/
    │   ├── librarian.md       Library selection and API research (writes no code)
    │   ├── implementer.md     Implementation (doesn't touch tests)
    │   ├── test-author.md     Writes tests (doesn't touch implementation)
    │   ├── test-runner.md     Runs tests and summarizes results (read-only)
    │   ├── debugger.md        Root-cause analysis and minimal fixes
    │   ├── reviewer.md        Code review (read-only)
    │   └── documenter.md      JSDoc / README / CHANGELOG
    └── skills/
        ├── _shared/           Shared code for the helper scripts
        └── <skill-name>/      SKILL.md and scripts/ (21 skills)
```

## Changing these definitions

```bash
npm test               # tests for the helper scripts
npm run audit:skills   # checks versions, references and descriptions
```
