---
name: OpenSpec UX Improvements
description: Three separate changes addressing external artifact storage, askQuestion integration in propose/explore, and a new /opsx:specs command
type: design
date: 2026-03-19
---

# OpenSpec UX Improvements

Three independent changes to address workflow pain points. Each ships as its own OpenSpec change.

---

## Change 1: External Artifact Directory (`add-external-artifact-dir`)

### Problem

Teams want to store OpenSpec artifacts (specs/, changes/) in a separate repo, not in every project repo. The current workaround — symlinking the `openspec/` folder — is fragile and non-portable.

### Design

Add a `dir` field to both existing config files. The CLI resolves the artifact directory at runtime using this order:

1. `openspec/config.yaml` → `dir` field (project-level override)
2. `~/.config/openspec/config.json` → `dir` field (user/global default)
3. `./openspec/` (current behavior, unchanged)

**`openspec/config.yaml`** (committed to project repo):
```yaml
# Thin config — no specs/ or changes/ dirs needed locally
dir: /path/to/specs-repo/openspec
```

**`~/.config/openspec/config.json`** (global default):
```json
{ "dir": "/path/to/specs-repo/openspec" }
```

The `openspec/` dir in the project repo becomes a thin wrapper — just `config.yaml` with a redirect. Actual artifact data lives wherever `dir` points (accessible via Claude's `--add-dir`).

### Implementation

- Add `dir` field to `ProjectConfigSchema` in `src/core/project-config.ts`
- Add `dir` field to `GlobalConfig` interface in `src/core/global-config.ts`
- New `resolveOpenSpecDir(cwd)` helper implementing the resolution order above
- Replace all direct uses of `OPENSPEC_DIR_NAME` constant with `resolveOpenSpecDir()` calls
- `openspec init --dir <path>` writes `openspec/config.yaml` with `dir` set, skips creating local `specs/` and `changes/` dirs
- `openspec config set dir <path>` updates either project or global config

---

## Change 2: `askQuestion` in Propose + Explore (`add-askquestion-to-propose-explore`)

### Problem

`/opsx:propose` and `/opsx:explore` don't reliably use `AskUserQuestion` to gather context before proceeding. Claude makes assumptions instead of asking, leading to artifacts that miss the mark.

### Design

**`/opsx:propose`:**
- After deriving the change name (from input or initial AskUserQuestion), use `AskUserQuestion` to ask: *"What are you trying to accomplish with `<name>`? Any constraints or context I should know?"*
- Skip this question only if the user's original input already contains sufficient context
- Remove the "prefer making reasonable decisions to keep momentum" guardrail — replace with: use `AskUserQuestion` when context is unclear

**`/opsx:explore`:**
- When topic is vague or no input given, open with `AskUserQuestion`: *"What's on your mind? Tell me what you want to explore."*
- Make `AskUserQuestion` the explicit mechanism for any direct question to the user during exploration (rather than just prose questions in the response)

Both changes apply to the command template (`.claude/commands/`) and the skill template (`.claude/skills/`). Running `openspec update` regenerates both.

### Implementation

- Update `getOpsxProposeCommandTemplate()` and `getOpsxProposeSkillTemplate()` in `src/core/templates/workflows/propose.ts`
- Update `getOpsxExploreCommandTemplate()` and `getExploreSkillTemplate()` in `src/core/templates/workflows/explore.ts`
- No CLI changes needed — pure template text updates

---

## Change 3: `/opsx:specs` Command (`add-specs-command`)

### Problem

When multiple changes are in progress, there's no easy way to see them all and focus on one. Users have to remember change names or dig through the filesystem.

### Design

New `/opsx:specs` command that lists in-progress changes and lets the user pick one to focus on.

**Behavior by case:**

| State | Behavior |
|-------|----------|
| No in-progress changes | Tell user, suggest `/opsx:propose` |
| One change | Skip selection, show its status directly |
| Multiple changes | Use `AskUserQuestion` with change names as preset options |

**After selection**, output a focused summary:
- Change name and location
- Artifact status (done vs. pending)
- Suggested next action (e.g., "Ready for `/opsx:apply`" or "Next: create `design.md`")

### Implementation

- New `src/core/templates/workflows/specs.ts` with `getOpsxSpecsCommandTemplate()` and `getOpsxSpecsSkillTemplate()`
- Wire into the template registry and command generation pipeline (same pattern as existing commands)
- Command ID: `specs` → generates `/opsx:specs`
- Uses `openspec list --json` and `openspec status --change "<name>"` — no new CLI commands needed

---

## Shipping Order

1. **`add-external-artifact-dir`** — foundational; path resolution affects all commands
2. **`add-askquestion-to-propose-explore`** — template-only changes, independent
3. **`add-specs-command`** — new command, independent

Changes 2 and 3 can be worked in parallel after Change 1 is merged.
