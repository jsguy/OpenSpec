# `/opsx:specs` Command Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a `/opsx:specs` slash command that lists in-progress changes and lets the user pick one to focus on.

**Architecture:** New workflow module `specs.ts` exporting a command template and skill template. Wired into the existing template registry (`skill-templates.ts` barrel), profiles (`ALL_WORKFLOWS`), and init wiring (`WORKFLOW_TO_SKILL_DIR`). The parity test must be updated with new hashes. No new CLI commands — the template uses existing `openspec list --json` and `openspec status --change <name> --json`.

**Tech Stack:** TypeScript, Vitest, SHA256 hashing (Node.js `crypto`)

---

## File Map

| Action | File | Change |
|--------|------|--------|
| Create | `src/core/templates/workflows/specs.ts` | New workflow module with command + skill templates |
| Modify | `src/core/templates/skill-templates.ts` | Add barrel export for specs templates |
| Modify | `src/core/profiles.ts` | Add `'specs'` to `ALL_WORKFLOWS` tuple |
| Modify | `src/core/init.ts` | Add `'specs'` to `WORKFLOW_TO_SKILL_DIR` |
| Modify | `test/core/templates/skill-templates-parity.test.ts` | Register new template functions and add expected hashes |
| Modify | `test/core/profiles.test.ts` | Update test expecting `ALL_WORKFLOWS` length/contents |

---

## How `WorkflowId` type updating works

`WorkflowId` is defined as `(typeof ALL_WORKFLOWS)[number]` in `src/core/profiles.ts`. Adding `'specs'` to the `ALL_WORKFLOWS` tuple automatically widens `WorkflowId` to include `'specs'`. **No manual type edit is needed.**

---

## Task 1: Write the `specs.ts` workflow module

**Files:**
- Create: `src/core/templates/workflows/specs.ts`

- [ ] **Step 1: Create the file with both template functions**

```typescript
// src/core/templates/workflows/specs.ts
import type { SkillTemplate, CommandTemplate } from '../types.js';

const SPECS_BODY = `Show all in-progress changes and focus the session on one.

---

**Steps**

1. **List in-progress changes**

   \`\`\`bash
   openspec list --json
   \`\`\`

   Parse the JSON array. Filter to changes where \`status\` is not \`"complete"\`.

2. **Handle each case:**

   **No in-progress changes:**
   Tell the user: "No changes in progress. Start one with \`/opsx:propose\`."
   Stop here.

   **Exactly one change:**
   Skip selection — proceed directly to step 3 with that change.

   **Multiple changes:**
   Use the **AskUserQuestion tool** with the change names as preset options:
   > "Which change do you want to work on?"
   Options: one per change name (e.g., \`add-dark-mode\`, \`fix-auth-bug\`)
   Wait for selection, then proceed to step 3.

3. **Show focused summary for the selected change**

   \`\`\`bash
   openspec status --change "<selected-name>" --json
   \`\`\`

   From the JSON output, construct a summary (do NOT print raw CLI output):

   \`\`\`
   ## Working on: <change-name>
   Location: openspec/changes/<change-name>/

   Artifacts:
   ✓ proposal.md
   ✓ design.md
   ✗ tasks.md  ← pending

   Next: create tasks.md — run /opsx:continue
   \`\`\`

   **Suggested next action logic:**
   - If every artifact ID listed in \`applyRequires\` has \`status: "done"\` in the artifacts array → "Ready for \`/opsx:apply\`"
   - Otherwise → "Next: create \`<first artifact with status != 'done'>\`"
   - If \`applyRequires\` is empty → "No apply requirements defined — check your schema"

**Output format rules:**
- Use ✓ for done artifacts, ✗ for pending
- List artifact filename (e.g., \`proposal.md\`), not artifact ID
- Keep the summary short — name, location, artifact list, one next-step line
- Do not print JSON or raw CLI output`;

export function getOpsxSpecsCommandTemplate(): CommandTemplate {
  return {
    name: 'OPSX: Specs',
    description: 'Show in-progress changes and focus the session on one',
    category: 'Workflow',
    tags: ['workflow', 'navigation'],
    content: SPECS_BODY,
  };
}

export function getOpsxSpecsSkillTemplate(): SkillTemplate {
  return {
    name: 'openspec-specs',
    description:
      'Show in-progress changes and let the user choose one to focus on. Use when the user wants to see what is in progress or pick up where they left off.',
    instructions: SPECS_BODY,
    license: 'MIT',
    compatibility: 'Requires openspec CLI.',
    metadata: { author: 'openspec', version: '1.0' },
  };
}
```

- [ ] **Step 2: Verify the file compiles**

```bash
pnpm build 2>&1 | grep -i error
```
Expected: no errors

- [ ] **Step 3: Commit**

```bash
git add src/core/templates/workflows/specs.ts
git commit -m "feat: add /opsx:specs workflow template"
```

---

## Task 2: Wire into the template registry and profiles

**Files:**
- Modify: `src/core/templates/skill-templates.ts`
- Modify: `src/core/profiles.ts`
- Modify: `src/core/init.ts`

- [ ] **Step 1: Add barrel export in `src/core/templates/skill-templates.ts`**

Add after the last existing export line:
```typescript
export { getOpsxSpecsCommandTemplate, getOpsxSpecsSkillTemplate } from './workflows/specs.js';
```

- [ ] **Step 2: Add `'specs'` to `ALL_WORKFLOWS` in `src/core/profiles.ts`**

```typescript
export const ALL_WORKFLOWS = [
  'propose',
  'explore',
  'new',
  'continue',
  'apply',
  'ff',
  'sync',
  'archive',
  'bulk-archive',
  'verify',
  'onboard',
  'specs',  // ← add here
] as const;
```

`WorkflowId` is derived automatically from this tuple — no additional type change needed.

- [ ] **Step 3: Add `'specs'` to `WORKFLOW_TO_SKILL_DIR` in `src/core/init.ts`**

```typescript
const WORKFLOW_TO_SKILL_DIR: Record<string, string> = {
  'explore': 'openspec-explore',
  'new': 'openspec-new-change',
  'continue': 'openspec-continue-change',
  'apply': 'openspec-apply-change',
  'ff': 'openspec-ff-change',
  'sync': 'openspec-sync-specs',
  'archive': 'openspec-archive-change',
  'bulk-archive': 'openspec-bulk-archive-change',
  'verify': 'openspec-verify-change',
  'onboard': 'openspec-onboard',
  'propose': 'openspec-propose',
  'specs': 'openspec-specs',  // ← add here
};
```

- [ ] **Step 4: Wire the template into `src/core/shared/skill-generation.ts`**

This is the critical step that makes `openspec update` actually install the command and skill. The barrel export in `skill-templates.ts` (Step 1) is just re-exporting; `skill-generation.ts` has hardcoded `all` arrays that must be extended.

**Add to imports** at the top of `src/core/shared/skill-generation.ts`:
```typescript
import {
  // ... existing imports ...
  getOpsxSpecsSkillTemplate,
  getOpsxSpecsCommandTemplate,
} from '../templates/skill-templates.js';
```

**Add to `getSkillTemplates` `all` array** (after the `propose` entry):
```typescript
{ template: getOpsxSpecsSkillTemplate(), dirName: 'openspec-specs', workflowId: 'specs' },
```

**Add to `getCommandTemplates` `all` array** (after the `propose` entry):
```typescript
{ template: getOpsxSpecsCommandTemplate(), id: 'specs' },
```

- [ ] **Step 5: Run full test suite — expect specific failures only**

```bash
pnpm test
```
Expected: FAIL on parity test (hashes stale) and profiles test (ALL_WORKFLOWS length mismatch). **Do NOT commit yet.** Fix these failures in Task 3 before committing.

---

## Task 3: Update tests

**Files:**
- Modify: `test/core/templates/skill-templates-parity.test.ts`
- Modify: `test/core/profiles.test.ts`

- [ ] **Step 1: Run the parity test to get the new actual hashes**

```bash
pnpm test test/core/templates/skill-templates-parity.test.ts 2>&1
```
Expected: FAIL. The output will show `Received` hashes. Copy them.

- [ ] **Step 2: Update `EXPECTED_FUNCTION_HASHES` in the parity test**

Add two new entries:
```typescript
const EXPECTED_FUNCTION_HASHES: Record<string, string> = {
  // ... existing entries unchanged ...
  getOpsxSpecsCommandTemplate: '<hash from step 1>',
  getOpsxSpecsSkillTemplate: '<hash from step 1>',
};
```

- [ ] **Step 3: Update `EXPECTED_GENERATED_SKILL_CONTENT_HASHES`**

Add:
```typescript
'openspec-specs': '<hash from step 1>',
```

- [ ] **Step 4: Register the new functions in the parity test**

In the `functionFactories` object in the parity test, add:
```typescript
getOpsxSpecsCommandTemplate,
getOpsxSpecsSkillTemplate,
```

In the `skillFactories` array, add:
```typescript
['openspec-specs', getOpsxSpecsSkillTemplate],
```

Import both functions at the top of the file.

- [ ] **Step 5: Run parity test — expect it to pass**

```bash
pnpm test test/core/templates/skill-templates-parity.test.ts
```
Expected: PASS

- [ ] **Step 6: Fix profiles test**

Run `test/core/profiles.test.ts` to see what's failing:
```bash
pnpm test test/core/profiles.test.ts
```

If the test checks `ALL_WORKFLOWS.length` or a specific array contents, update it to include `'specs'`.

- [ ] **Step 7: Run full test suite**

```bash
pnpm test
```
Expected: all PASS

- [ ] **Step 8: Commit Task 2 + Task 3 together**

The wiring and test updates must be committed together (tests were failing after Task 2 Step 5):

```bash
git add src/core/templates/skill-templates.ts src/core/profiles.ts src/core/init.ts src/core/shared/skill-generation.ts test/core/templates/skill-templates-parity.test.ts test/core/profiles.test.ts
git commit -m "feat: wire /opsx:specs into template registry, profiles, and init"
```

**Note on `CORE_WORKFLOWS`:** `specs` is intentionally NOT added to `CORE_WORKFLOWS` (which drives the `core` profile: `['propose', 'explore', 'apply', 'archive']`). The specs command is a navigation aid for power users who have multiple changes in progress — it is not part of the streamlined new-user experience. Users who want it can enable it via the `custom` profile.

---

## Final verification

- [ ] **Build the project**

```bash
pnpm build
```
Expected: no TypeScript errors

- [ ] **Smoke test: install the new command in a test project**

```bash
mkdir /tmp/specs-test && cd /tmp/specs-test
node /path/to/openspec/bin/openspec.js init
node /path/to/openspec/bin/openspec.js update
cat .claude/commands/opsx/specs.md  # should exist with correct content
```

- [ ] **Verify `specs` appears in the `custom` profile workflow list**

```bash
node /path/to/openspec/bin/openspec.js config profile
# Select 'custom' → workflows list should include 'specs'
```
