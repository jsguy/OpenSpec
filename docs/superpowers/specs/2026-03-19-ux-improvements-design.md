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

Teams want to store OpenSpec artifacts (`specs/`, `changes/`) in a separate repo, not in every project repo. The current workaround — symlinking the `openspec/` folder — is fragile and non-portable.

### Design

Add a `dir` field to both existing config files. The CLI resolves the artifact directory at runtime using this order:

1. `openspec/config.yaml` → `dir` field (project-level override)
2. `~/.config/openspec/config.json` → `dir` field (user/global default)
3. `./openspec/` (current behavior, unchanged)

**`openspec/config.yaml`** (committed to project repo, `schema` optional when `dir` is set):
```yaml
# Thin config — no specs/ or changes/ dirs needed locally
dir: /path/to/specs-repo/openspec
```

**`~/.config/openspec/config.json`** (global default):
```json
{ "dir": "/path/to/specs-repo/openspec" }
```

The `openspec/` dir in the project repo becomes a thin wrapper — just `config.yaml` with a redirect. Actual artifact data lives wherever `dir` points (accessible via Claude's `--add-dir`).

**Path semantics:** `dir` values are resolved relative to the project root when relative (e.g., `../specs-repo/openspec`). Absolute paths are used as-is. Resolution is **not** recursive — `dir` is only read from the project-local `openspec/config.yaml` and the global config, never from the resolved dir's config.

### Schema field optionality

Currently `schema` is required in `ProjectConfigSchema`. When `dir` is set, `schema` becomes optional — the expectation is that the remote dir's own config handles schema resolution. An implementer should make `schema` conditionally optional (required only when `dir` is absent or when explicit override is needed).

### Implementation

- Add `dir` field (optional string) to `ProjectConfigSchema` in `src/core/project-config.ts`; make `schema` optional when `dir` is present
- Add `dir` field (optional string) to `GlobalConfig` interface in `src/core/global-config.ts`
- New `resolveOpenSpecDir(cwd)` helper in `src/core/config.ts` implementing the resolution order above
- **Full path migration:** Replace ALL path constructions that produce `openspec/`-rooted paths. This includes:
  - Direct uses of `OPENSPEC_DIR_NAME` constant (~10 occurrences)
  - Hardcoded `path.join(..., 'openspec', ...)` patterns (~45 occurrences across `src/core/list.ts`, `src/commands/workflow/shared.ts`, `src/utils/`, and others)
  - A grep for `'openspec'` and `"openspec"` as path segments in `src/` is the definitive list
- `openspec init --dir <path>` writes `openspec/config.yaml` with `dir` set, skips creating local `specs/` and `changes/` dirs. If local `specs/` or `changes/` dirs already exist (i.e., re-init on an existing project), leave them in place and emit a warning: "Local specs/ and changes/ dirs exist but dir is set — artifact reads/writes will use `<dir>`, not the local directories." Do not delete them; that is a destructive action the user must take manually.
- `openspec config set dir <path> [--project | --global]`: `--project` updates `openspec/config.yaml`, `--global` updates the global config JSON. If neither flag is given and `openspec/config.yaml` exists, default to `--project`; otherwise default to `--global`

---

## Change 2: `askQuestion` in Propose + Explore (`add-askquestion-to-propose-explore`)

### Problem

`/opsx:propose` doesn't gather requirements context before generating artifacts — it makes assumptions. `/opsx:explore` has no guidance on using `AskUserQuestion` when invoked with no input.

### Design

**`/opsx:propose`:**
- After deriving the change name, check if the input already contains sufficient context. Sufficient context means the input includes both the intent **and** at least one constraint, scope boundary, or technical detail. If not, use `AskUserQuestion` to ask: *"What are you trying to accomplish with `<name>`? Any constraints or context I should know?"*
- Remove the "prefer making reasonable decisions to keep momentum" guardrail — replace with: use `AskUserQuestion` when context is unclear

**`/opsx:explore`:**
- Only when `/opsx:explore` is invoked with **no input at all** (empty), open with `AskUserQuestion`: *"What's on your mind? Tell me what you want to explore."*
- When input is vague but present (e.g., "real-time collaboration"), proceed with the existing free-form stance — the current template handles this well with diagrams and open threads. Do not gate vague input behind a structured question, as this contradicts explore's free-form philosophy.

Both changes apply to the command template (`.claude/commands/`) and the skill template (`.claude/skills/`). Running `openspec update` regenerates both.

### Implementation

- Update `getOpsxProposeCommandTemplate()` and `getOpsxProposeSkillTemplate()` in `src/core/templates/workflows/propose.ts`
- Update `getOpsxExploreCommandTemplate()` and `getExploreSkillTemplate()` in `src/core/templates/workflows/explore.ts`
- No CLI changes needed — pure template text updates

---

## Change 3: `/opsx:specs` Command (`add-specs-command`)

### Problem

When multiple changes are in progress, there's no easy way to see them all and focus on one. Users have to remember change names or dig through the filesystem.

### Naming note

The command is `/opsx:specs` (for "open specs / what am I working on?"). This is distinct from `openspec list specs` (CLI subcommand listing spec directories). The slash command operates in the AI assistant context, not the CLI; the naming collision is minimal in practice. If confusion proves real post-ship, `/opsx:changes` is the fallback name.

### Design

New `/opsx:specs` command that lists in-progress changes and lets the user pick one to focus on.

**Behavior by case:**

| State | Behavior |
|-------|----------|
| No in-progress changes | Tell user, suggest `/opsx:propose` |
| One change | Skip selection; Claude constructs summary from status JSON |
| Multiple changes | `AskUserQuestion` with change names as preset options; then construct summary for selected change |

**After selection**, Claude calls `openspec status --change "<name>" --json`, parses the output, and constructs a summary:
- Change name and location
- Per-artifact status (done vs. pending), derived from the `artifacts` array in status JSON
- Suggested next action: if all `applyRequires` artifacts have `status: "done"` → "Ready for `/opsx:apply`"; otherwise → "Next: create `<first-pending-artifact>`"

Claude constructs this summary itself — it does not print raw CLI output.

The selection list (for multiple changes) uses `openspec list --json` for change names only. Artifact-level detail is fetched via a separate `openspec status` call after the user selects.

### Profiles / installation wiring

The new `specs` workflow must be added to:
- `ALL_WORKFLOWS` tuple in `src/core/profiles.ts`
- `WORKFLOW_TO_SKILL_DIR` map in `src/core/init.ts`

Without these additions, `openspec update` will not install the command or skill.

### Implementation

- New `src/core/templates/workflows/specs.ts` with `getOpsxSpecsCommandTemplate()` and `getOpsxSpecsSkillTemplate()`
- Wire into template registry and command generation pipeline (same pattern as existing commands)
- Command ID: `specs` → generates `/opsx:specs`
- Add `specs` to `ALL_WORKFLOWS` in `src/core/profiles.ts` — `WorkflowId` is derived automatically from that tuple via `(typeof ALL_WORKFLOWS)[number]`, so no manual type edit is needed
- Add `specs` to `WORKFLOW_TO_SKILL_DIR` in `src/core/init.ts`

---

## Shipping Order

1. **`add-external-artifact-dir`** — foundational; path resolution affects all commands
2. **`add-askquestion-to-propose-explore`** — template-only, can proceed after Change 1 merges
3. **`add-specs-command`** — new command, can proceed after Change 1 merges

Changes 2 and 3 can be worked in parallel after Change 1 is merged. Note: both templates in Changes 2 and 3 contain hardcoded `openspec/changes/<name>/` path references in their template body text. These paths are instructions to the AI assistant, not runtime code paths — they are out of scope for Change 1's `resolveOpenSpecDir()` migration. If external dir support is needed inside template-embedded paths, that is a follow-on task.
