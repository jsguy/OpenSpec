# AskUserQuestion in Propose + Explore Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Update `/opsx:propose` and `/opsx:explore` command/skill templates to use `AskUserQuestion` for context-gathering, so Claude asks rather than assumes.

**Architecture:** Pure template text changes in two workflow files (`propose.ts`, `explore.ts`). The parity test in `test/core/templates/skill-templates-parity.test.ts` uses SHA256 hashes to detect unintentional template changes — these hashes must be updated after each intentional change. No CLI code changes.

**Tech Stack:** TypeScript, Vitest, SHA256 hashing (Node.js `crypto`)

---

## File Map

| Action | File | Change |
|--------|------|--------|
| Modify | `src/core/templates/workflows/propose.ts` | Update both command and skill template text |
| Modify | `src/core/templates/workflows/explore.ts` | Update both command and skill template text |
| Modify | `test/core/templates/skill-templates-parity.test.ts` | Update SHA256 hashes for all 4 changed functions |

---

## How the parity test works

`test/core/templates/skill-templates-parity.test.ts` hashes the stringified output of each template function and compares against stored expected hashes. When you change a template intentionally, the test will FAIL with a hash mismatch. To fix it:

1. Run `pnpm test test/core/templates/skill-templates-parity.test.ts` — it will output the actual hashes
2. Copy the new actual hashes into `EXPECTED_FUNCTION_HASHES` and `EXPECTED_GENERATED_SKILL_CONTENT_HASHES`
3. Re-run — it should PASS

This is intentional: it forces you to consciously acknowledge template changes.

---

## Task 1: Update `/opsx:propose` templates

**Files:**
- Modify: `src/core/templates/workflows/propose.ts`
- Modify: `test/core/templates/skill-templates-parity.test.ts`

The propose template has two places to update: `getOpsxProposeCommandTemplate()` and `getOpsxProposeSkillTemplate()`. Both have near-identical content — apply the same changes to both.

**Changes to make:**

1. In Step 1, expand the AskUserQuestion use from "no input provided" to also fire when input lacks context:

Current Step 1 (command template):
```
1. **If no input provided, ask what they want to build**
   Use the **AskUserQuestion tool** (open-ended, no preset options) to ask:
   > "What change do you want to work on? Describe what you want to build or fix."
```

Replace with:
```
1. **Understand what to build**

   a. If no input is provided, use the **AskUserQuestion tool** (open-ended) to ask:
      > "What change do you want to work on? Describe what you want to build or fix."

   b. Once you have a description (from the argument or the question above), check if it contains **sufficient context**: intent plus at least one constraint, scope boundary, or technical detail.

      If context is insufficient, use **AskUserQuestion** to ask:
      > "What are you trying to accomplish with `<name>`? Any constraints or context I should know?"

      Examples of sufficient context: "add dark mode — must work in Safari, no new dependencies"
      Examples of insufficient context: "add dark mode" (intent only, no constraints)

   From the description, derive a kebab-case name (e.g., "add user authentication" → `add-user-auth`).

   **IMPORTANT**: Do NOT proceed to artifact creation without understanding what the user wants to build.
```

2. Replace the existing guardrail:

Current:
```
- If context is critically unclear, ask the user - but prefer making reasonable decisions to keep momentum
```

Replace with:
```
- If context is critically unclear, use **AskUserQuestion** to ask — do not assume
```

- [ ] **Step 1: Verify the parity test currently passes (baseline)**

```bash
pnpm test test/core/templates/skill-templates-parity.test.ts
```
Expected: PASS (establishes baseline before changes)

- [ ] **Step 2: Apply the propose template changes**

In `src/core/templates/workflows/propose.ts`, apply the changes described above to BOTH:
- `getOpsxProposeCommandTemplate()` → the `content` string
- `getOpsxProposeSkillTemplate()` → the `instructions` string

The changes are identical for both functions.

- [ ] **Step 3: Run parity test — expect it to fail with new hashes**

```bash
pnpm test test/core/templates/skill-templates-parity.test.ts 2>&1
```
Expected: FAIL — the test output will show `Received` hashes for `getOpsxProposeCommandTemplate` and `getOpsxProposeSkillTemplate` (and `openspec-propose` in generated content). Copy these values.

- [ ] **Step 4: Update hashes in the parity test**

In `test/core/templates/skill-templates-parity.test.ts`, update:
- `EXPECTED_FUNCTION_HASHES.getOpsxProposeCommandTemplate` — new hash from step 3
- `EXPECTED_FUNCTION_HASHES.getOpsxProposeSkillTemplate` — new hash from step 3
- `EXPECTED_GENERATED_SKILL_CONTENT_HASHES['openspec-propose']` — new hash from step 3

- [ ] **Step 5: Run parity test — expect it to pass**

```bash
pnpm test test/core/templates/skill-templates-parity.test.ts
```
Expected: PASS

- [ ] **Step 6: Run full test suite**

```bash
pnpm test
```
Expected: all PASS

- [ ] **Step 7: Commit**

```bash
git add src/core/templates/workflows/propose.ts test/core/templates/skill-templates-parity.test.ts
git commit -m "feat: use AskUserQuestion for context gathering in /opsx:propose"
```

---

## Task 2: Update `/opsx:explore` templates

**Files:**
- Modify: `src/core/templates/workflows/explore.ts`
- Modify: `test/core/templates/skill-templates-parity.test.ts`

The explore template has two functions: `getExploreSkillTemplate()` and `getOpsxExploreCommandTemplate()`. Apply changes to both.

**Change to make:**

The explore command's free-form nature must be preserved. The only case where `AskUserQuestion` is added is when invoked with **completely empty input**.

In the command template (`getOpsxExploreCommandTemplate`), the `Input:` section currently reads:
```
**Input**: The argument after `/opsx:explore` is whatever the user wants to think about. Could be:
- A vague idea: "real-time collaboration"
- A specific problem: "the auth system is getting unwieldy"
- A change name: "add-dark-mode" (to explore in context of that change)
- A comparison: "postgres vs sqlite for this"
- Nothing (just enter explore mode)
```

Add a new handling note for the empty case:
```
**Input handling**:
- If the argument is non-empty (even vague), proceed directly into the stance below — the existing diagrams and open-thread approach handles vague input well.
- If invoked with **no argument at all**, use **AskUserQuestion** (open-ended) to ask:
  > "What's on your mind? Tell me what you want to explore."
  Then proceed with whatever they say.
```

Apply the same addition to the skill template (`getExploreSkillTemplate`) — add it at the top of the `instructions` string, before `## The Stance`.

- [ ] **Step 1: Apply the explore template changes**

In `src/core/templates/workflows/explore.ts`, apply the changes described above to BOTH:
- `getOpsxExploreCommandTemplate()` → the `content` string
- `getExploreSkillTemplate()` → the `instructions` string

- [ ] **Step 2: Run parity test — expect it to fail with new hashes**

```bash
pnpm test test/core/templates/skill-templates-parity.test.ts 2>&1
```
Expected: FAIL — copy the new `Received` hashes for `getOpsxExploreCommandTemplate`, `getExploreSkillTemplate`, and `openspec-explore`.

- [ ] **Step 3: Update hashes in the parity test**

In `test/core/templates/skill-templates-parity.test.ts`, update:
- `EXPECTED_FUNCTION_HASHES.getOpsxExploreCommandTemplate`
- `EXPECTED_FUNCTION_HASHES.getExploreSkillTemplate`
- `EXPECTED_GENERATED_SKILL_CONTENT_HASHES['openspec-explore']`

- [ ] **Step 4: Run parity test — expect it to pass**

```bash
pnpm test test/core/templates/skill-templates-parity.test.ts
```
Expected: PASS

- [ ] **Step 5: Run full test suite**

```bash
pnpm test
```
Expected: all PASS

- [ ] **Step 6: Commit**

```bash
git add src/core/templates/workflows/explore.ts test/core/templates/skill-templates-parity.test.ts
git commit -m "feat: use AskUserQuestion on empty invocation of /opsx:explore"
```

---

## Final verification

- [ ] **Build the project and regenerate commands**

```bash
pnpm build
```
Expected: no TypeScript errors

- [ ] **Verify updated command files look correct**

After building, the updated templates will be installed by `openspec update`. Inspect the generated command file content manually to verify the AskUserQuestion instructions appear correctly:

```bash
# In a test project that has run openspec update:
cat .claude/commands/opsx/propose.md | grep -A5 "AskUserQuestion"
cat .claude/commands/opsx/explore.md | grep -A5 "AskUserQuestion"
```
