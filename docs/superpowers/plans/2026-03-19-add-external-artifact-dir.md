# External Artifact Directory Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a `dir` config option so OpenSpec artifact storage (`specs/`, `changes/`) can live outside the project repo.

**Architecture:** A new `resolveOpenSpecDir(cwd)` helper centralises all artifact path resolution. It reads `dir` from `openspec/config.yaml` (project-level) then from the global JSON config, falling back to `./openspec/`. Every file that currently hard-codes an `openspec/` path segment is updated to call this helper instead.

**Tech Stack:** TypeScript, Vitest, Zod, Node.js `fs`/`path`/`os`

---

## File Map

| Action | File | Change |
|--------|------|--------|
| Modify | `src/core/config.ts` | Add `resolveOpenSpecDir(cwd)` export |
| Modify | `src/core/project-config.ts` | Add optional `dir` field; make `schema` optional when `dir` is present |
| Modify | `src/core/global-config.ts` | Add optional `dir` field to `GlobalConfig` |
| Modify | `src/utils/item-discovery.ts` | Replace 3 hardcoded `openspec` path constructions |
| Modify | `src/utils/change-utils.ts` | Replace hardcoded `openspec/changes` path at line 142 |
| Modify | `src/core/artifact-graph/instruction-loader.ts` | Replace hardcoded `openspec/changes` path at line 178 |
| Modify | `src/core/list.ts` | Replace 2 hardcoded paths (lines 82, 155) |
| Modify | `src/core/view.ts` | Replace 3 hardcoded paths (lines 9, 86, 133) |
| Modify | `src/core/archive.ts` | Replace 2 hardcoded paths (lines 56, 58) |
| Modify | `src/core/specs-apply.ts` | Replace 2 hardcoded paths (lines 385, 386) |
| Modify | `src/commands/change.ts` | Replace 3 hardcoded paths (lines 29, 98, 186) |
| Modify | `src/commands/validate.ts` | Replace 4 hardcoded paths (lines 133, 142, 200, 209) |
| Modify | `src/commands/workflow/instructions.ts` | Replace hardcoded path at line 314 |
| Modify | `src/commands/workflow/shared.ts` | Replace 2 hardcoded paths (lines 94, 131) |
| Modify | `src/commands/workflow/new-change.ts` | Replace hardcoded path at line 51 |
| **Skip** | `src/commands/schema.ts` line 871 | Config path — always reads from project-local `openspec/config.yaml`, not artifact storage. Do NOT migrate. |
| Modify | `src/core/legacy-cleanup.ts` | Replace 3 hardcoded paths (lines 277, 281, 413) |
| Modify | `src/core/init.ts` | Add `--dir` flag; skip creating local `specs/`/`changes/` when `dir` is set; warn when re-init with existing dirs; replace `OPENSPEC_DIR_NAME` usages |
| Modify | `src/core/update.ts` | Replace `OPENSPEC_DIR_NAME` usage at line 84 |
| Modify | `src/commands/config.ts` | Replace `OPENSPEC_DIR_NAME` usages; add `config set dir` subcommand |
| Modify | `test/core/project-config.test.ts` | Add tests for `dir` field parsing |
| Modify | `test/core/global-config.test.ts` | Add tests for `dir` field |
| Create | `test/core/resolve-openspec-dir.test.ts` | Unit tests for `resolveOpenSpecDir()` |

---

## Task ordering note

**Task 1 and Task 2 are interdependent.** `resolveOpenSpecDir` in Task 1 accesses `projectConfig?.dir`, but `dir` is not on `ProjectConfig` until Task 2. The code will not compile until both tasks are complete. Implement them in order (Task 1 first, then Task 2) in the same session **before committing Task 1**. The commit for Task 1 should only be made after Task 2 passes its tests and the full suite is green.

---

## Task 1: `resolveOpenSpecDir()` helper

**Files:**
- Modify: `src/core/config.ts`
- Create: `test/core/resolve-openspec-dir.test.ts`

- [ ] **Step 1: Write the failing tests**

```typescript
// test/core/resolve-openspec-dir.test.ts
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';
import { resolveOpenSpecDir } from '../../src/core/config.js';

describe('resolveOpenSpecDir', () => {
  let tempDir: string;
  let originalEnv: NodeJS.ProcessEnv;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'openspec-resolve-test-'));
    originalEnv = { ...process.env };
    // Isolate from real global config
    process.env.XDG_CONFIG_HOME = path.join(tempDir, 'xdg-config');
  });

  afterEach(() => {
    process.env = originalEnv;
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('returns ./openspec when no config exists', () => {
    const result = resolveOpenSpecDir(tempDir);
    expect(result).toBe(path.join(tempDir, 'openspec'));
  });

  it('returns global config dir when global config has dir', () => {
    const externalDir = path.join(tempDir, 'external', 'openspec');
    const globalConfigDir = path.join(tempDir, 'xdg-config', 'openspec');
    fs.mkdirSync(globalConfigDir, { recursive: true });
    fs.writeFileSync(
      path.join(globalConfigDir, 'config.json'),
      JSON.stringify({ dir: externalDir })
    );

    const result = resolveOpenSpecDir(tempDir);
    expect(result).toBe(externalDir);
  });

  it('returns project config dir when openspec/config.yaml has dir', () => {
    const externalDir = path.join(tempDir, 'project-external', 'openspec');
    const openspecDir = path.join(tempDir, 'openspec');
    fs.mkdirSync(openspecDir, { recursive: true });
    fs.writeFileSync(
      path.join(openspecDir, 'config.yaml'),
      `dir: ${externalDir}\n`
    );

    const result = resolveOpenSpecDir(tempDir);
    expect(result).toBe(externalDir);
  });

  it('project config dir takes precedence over global config dir', () => {
    const globalExternalDir = path.join(tempDir, 'global-external', 'openspec');
    const projectExternalDir = path.join(tempDir, 'project-external', 'openspec');

    const globalConfigDir = path.join(tempDir, 'xdg-config', 'openspec');
    fs.mkdirSync(globalConfigDir, { recursive: true });
    fs.writeFileSync(
      path.join(globalConfigDir, 'config.json'),
      JSON.stringify({ dir: globalExternalDir })
    );

    const openspecDir = path.join(tempDir, 'openspec');
    fs.mkdirSync(openspecDir, { recursive: true });
    fs.writeFileSync(
      path.join(openspecDir, 'config.yaml'),
      `dir: ${projectExternalDir}\n`
    );

    const result = resolveOpenSpecDir(tempDir);
    expect(result).toBe(projectExternalDir);
  });

  it('resolves relative dir paths in project config against cwd', () => {
    const openspecDir = path.join(tempDir, 'openspec');
    fs.mkdirSync(openspecDir, { recursive: true });
    fs.writeFileSync(
      path.join(openspecDir, 'config.yaml'),
      `dir: ../sibling-repo/openspec\n`
    );

    const result = resolveOpenSpecDir(tempDir);
    expect(result).toBe(path.resolve(tempDir, '../sibling-repo/openspec'));
  });

  it('global config dir must be absolute — relative global dir logs warning and falls back to default', () => {
    const globalConfigDir = path.join(tempDir, 'xdg-config', 'openspec');
    fs.mkdirSync(globalConfigDir, { recursive: true });
    fs.writeFileSync(
      path.join(globalConfigDir, 'config.json'),
      JSON.stringify({ dir: '../relative-path/openspec' }) // relative — invalid in global config
    );

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const result = resolveOpenSpecDir(tempDir);
    warnSpy.mockRestore();

    // Falls back to default because global relative paths are not supported
    expect(result).toBe(path.join(tempDir, 'openspec'));
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
pnpm test test/core/resolve-openspec-dir.test.ts
```
Expected: FAIL — `resolveOpenSpecDir is not exported`

- [ ] **Step 3: Add `resolveOpenSpecDir` to `src/core/config.ts`**

```typescript
// Add these imports at the top of src/core/config.ts
import * as path from 'node:path';
import { readProjectConfig } from './project-config.js';
import { getGlobalConfig } from './global-config.js';

// Add after existing exports:
/**
 * Resolves the OpenSpec artifact directory for a given project root.
 *
 * Resolution order:
 * 1. openspec/config.yaml `dir` field (project-level)
 * 2. Global config `dir` field (~/.config/openspec/config.json)
 * 3. Default: <cwd>/openspec/
 *
 * Relative `dir` paths are resolved against `cwd`.
 * Resolution is NOT recursive — dir is only read from project and global config,
 * never from the resolved dir's own config.
 */
export function resolveOpenSpecDir(cwd: string): string {
  // 1. Project config: supports absolute or relative paths (resolved against cwd)
  const projectConfig = readProjectConfig(cwd);
  if (projectConfig?.dir) {
    return path.resolve(cwd, projectConfig.dir);
  }

  // 2. Global config: absolute paths only — a global dir has no meaningful relation
  //    to whichever project is calling this function, so relative paths are rejected.
  const globalConfig = getGlobalConfig();
  if (globalConfig.dir) {
    if (!path.isAbsolute(globalConfig.dir)) {
      console.warn(
        `Global config 'dir' must be an absolute path (got: "${globalConfig.dir}"). Ignoring.`
      );
    } else {
      return globalConfig.dir;
    }
  }

  // 3. Default
  return path.join(cwd, OPENSPEC_DIR_NAME);
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
pnpm test test/core/resolve-openspec-dir.test.ts
```
Expected: all 5 PASS

- [ ] **Step 5: Commit**

```bash
git add src/core/config.ts test/core/resolve-openspec-dir.test.ts
git commit -m "feat: add resolveOpenSpecDir() helper for external artifact dir support"
```

---

## Task 2: Add `dir` to project config and global config

**Files:**
- Modify: `src/core/project-config.ts`
- Modify: `src/core/global-config.ts`
- Modify: `test/core/project-config.test.ts`
- Modify: `test/core/global-config.test.ts`

- [ ] **Step 1: Write failing tests for `dir` in project config**

Add to `test/core/project-config.test.ts` inside `describe('readProjectConfig')`:

```typescript
it('should parse config with dir field only (schema optional when dir present)', () => {
  const configDir = path.join(tempDir, 'openspec');
  fs.mkdirSync(configDir, { recursive: true });
  fs.writeFileSync(
    path.join(configDir, 'config.yaml'),
    `dir: /path/to/external/openspec\n`
  );

  const config = readProjectConfig(tempDir);
  expect(config).toEqual({ dir: '/path/to/external/openspec' });
  expect(consoleWarnSpy).not.toHaveBeenCalled();
});

it('should parse config with both dir and schema', () => {
  const configDir = path.join(tempDir, 'openspec');
  fs.mkdirSync(configDir, { recursive: true });
  fs.writeFileSync(
    path.join(configDir, 'config.yaml'),
    `schema: spec-driven\ndir: /path/to/external/openspec\n`
  );

  const config = readProjectConfig(tempDir);
  expect(config?.dir).toBe('/path/to/external/openspec');
  expect(config?.schema).toBe('spec-driven');
});

it('should warn on invalid dir field (non-string)', () => {
  const configDir = path.join(tempDir, 'openspec');
  fs.mkdirSync(configDir, { recursive: true });
  fs.writeFileSync(
    path.join(configDir, 'config.yaml'),
    `dir: 123\n`
  );

  readProjectConfig(tempDir);
  expect(consoleWarnSpy).toHaveBeenCalledWith(
    expect.stringContaining("'dir' field")
  );
});
```

Add to `test/core/global-config.test.ts` inside the main describe block:

```typescript
describe('dir field', () => {
  it('should read dir from global config', () => {
    process.env.XDG_CONFIG_HOME = tempDir;
    const configDir = path.join(tempDir, 'openspec');
    fs.mkdirSync(configDir, { recursive: true });
    fs.writeFileSync(
      path.join(configDir, 'config.json'),
      JSON.stringify({ dir: '/path/to/external/openspec' })
    );

    const config = getGlobalConfig();
    expect(config.dir).toBe('/path/to/external/openspec');
  });

  it('should return undefined dir when not set', () => {
    process.env.XDG_CONFIG_HOME = tempDir;
    // No config file
    const config = getGlobalConfig();
    expect(config.dir).toBeUndefined();
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
pnpm test test/core/project-config.test.ts test/core/global-config.test.ts
```
Expected: new tests FAIL

- [ ] **Step 3: Add `dir` to `ProjectConfigSchema` in `src/core/project-config.ts`**

Replace the `schema` field definition and add `dir`:

```typescript
export const ProjectConfigSchema = z.object({
  // Optional: schema (required when dir is not set; optional when redirecting to external dir)
  schema: z
    .string()
    .min(1)
    .optional()
    .describe('The workflow schema to use (e.g., "spec-driven")'),

  // Optional: external artifact directory
  dir: z
    .string()
    .min(1)
    .optional()
    .describe('Path to external OpenSpec artifact directory (absolute or relative to project root)'),

  // ... existing context and rules fields unchanged
```

In `readProjectConfig`, add parsing for the `dir` field (same resilient pattern as other fields):

```typescript
// After the rules parsing block, before the return:
if (raw.dir !== undefined) {
  const dirField = z.string().min(1);
  const dirResult = dirField.safeParse(raw.dir);
  if (dirResult.success) {
    config.dir = dirResult.data;
  } else {
    console.warn(`Invalid 'dir' field in config (must be non-empty string)`);
  }
}
```

- [ ] **Step 4: Add `dir` to `GlobalConfig` in `src/core/global-config.ts`**

```typescript
export interface GlobalConfig {
  featureFlags?: Record<string, boolean>;
  profile?: Profile;
  delivery?: Delivery;
  workflows?: string[];
  dir?: string; // External artifact directory path
}
```

- [ ] **Step 5: Run tests to verify they pass**

```bash
pnpm test test/core/project-config.test.ts test/core/global-config.test.ts test/core/resolve-openspec-dir.test.ts
```
Expected: all PASS

- [ ] **Step 6: Commit**

```bash
git add src/core/project-config.ts src/core/global-config.ts test/core/project-config.test.ts test/core/global-config.test.ts
git commit -m "feat: add dir field to project and global config for external artifact directory"
```

---

## Task 3: Migrate utility files

**Files:**
- Modify: `src/utils/item-discovery.ts`
- Modify: `src/utils/change-utils.ts`
- Modify: `src/core/artifact-graph/instruction-loader.ts`

These files build artifact paths. Replace hardcoded `openspec` segments with `resolveOpenSpecDir(cwd)`.

- [ ] **Step 1: Check existing tests pass before touching anything**

```bash
pnpm test test/core/artifact-graph test/utils 2>/dev/null || pnpm test
```

- [ ] **Step 2: Migrate `src/utils/item-discovery.ts`**

The file uses `root` as the project directory. Import and use `resolveOpenSpecDir`:

```typescript
import { resolveOpenSpecDir } from '../core/config.js';

export function discoverChanges(root: string) {
  const openspecDir = resolveOpenSpecDir(root);
  const changesPath = path.join(openspecDir, 'changes');
  // ...
}

export function discoverSpecs(root: string) {
  const openspecDir = resolveOpenSpecDir(root);
  const specsPath = path.join(openspecDir, 'specs');
  // ...
}

export function discoverArchive(root: string) {
  const openspecDir = resolveOpenSpecDir(root);
  const archivePath = path.join(openspecDir, 'changes', 'archive');
  // ...
}
```

- [ ] **Step 3: Migrate `src/utils/change-utils.ts` line 142**

```typescript
import { resolveOpenSpecDir } from '../core/config.js';

// Replace:
//   const changeDir = path.join(projectRoot, 'openspec', 'changes', name);
// With:
const changeDir = path.join(resolveOpenSpecDir(projectRoot), 'changes', name);
```

- [ ] **Step 4: Migrate `src/core/artifact-graph/instruction-loader.ts` line 178**

```typescript
import { resolveOpenSpecDir } from '../config.js';

// Replace:
//   const changeDir = path.join(projectRoot, 'openspec', 'changes', changeName);
// With:
const changeDir = path.join(resolveOpenSpecDir(projectRoot), 'changes', changeName);
```

- [ ] **Step 5: Run full test suite**

```bash
pnpm test
```
Expected: all existing tests PASS

- [ ] **Step 6: Commit**

```bash
git add src/utils/item-discovery.ts src/utils/change-utils.ts src/core/artifact-graph/instruction-loader.ts
git commit -m "refactor: migrate utility files to use resolveOpenSpecDir()"
```

---

## Task 4: Migrate core files

**Files:**
- Modify: `src/core/list.ts`
- Modify: `src/core/view.ts`
- Modify: `src/core/archive.ts`
- Modify: `src/core/specs-apply.ts`
- Modify: `src/core/legacy-cleanup.ts`

Same pattern: import `resolveOpenSpecDir` and replace all `path.join(..., 'openspec', ...)` artifact path constructions.

- [ ] **Step 1: Migrate `src/core/list.ts` (lines 82, 155)**

```typescript
import { resolveOpenSpecDir } from './config.js';

// In listChanges function, replace:
//   const changesDir = path.join(targetPath, 'openspec', 'changes');
// With:
const changesDir = path.join(resolveOpenSpecDir(targetPath), 'changes');

// In listSpecs function, replace:
//   const specsDir = path.join(targetPath, 'openspec', 'specs');
// With:
const specsDir = path.join(resolveOpenSpecDir(targetPath), 'specs');
```

- [ ] **Step 2: Migrate `src/core/view.ts` (lines 9, 86, 133)**

```typescript
import { resolveOpenSpecDir } from './config.js';

// Replace:
//   const openspecDir = path.join(targetPath, 'openspec');
// With:
const openspecDir = resolveOpenSpecDir(targetPath);
// (subsequent path.join(openspecDir, 'changes') and path.join(openspecDir, 'specs') remain unchanged)
```

- [ ] **Step 3: Migrate `src/core/archive.ts` (lines 56, 58)**

```typescript
import { resolveOpenSpecDir } from './config.js';

// Replace both:
//   const changesDir = path.join(targetPath, 'openspec', 'changes');
//   const mainSpecsDir = path.join(targetPath, 'openspec', 'specs');
// With:
const openspecDir = resolveOpenSpecDir(targetPath);
const changesDir = path.join(openspecDir, 'changes');
const mainSpecsDir = path.join(openspecDir, 'specs');
```

- [ ] **Step 4: Migrate `src/core/specs-apply.ts` (lines 385, 386)**

```typescript
import { resolveOpenSpecDir } from './config.js';

// Replace:
//   const changeDir = path.join(projectRoot, 'openspec', 'changes', changeName);
//   const mainSpecsDir = path.join(projectRoot, 'openspec', 'specs');
// With:
const openspecDir = resolveOpenSpecDir(projectRoot);
const changeDir = path.join(openspecDir, 'changes', changeName);
const mainSpecsDir = path.join(openspecDir, 'specs');
```

- [ ] **Step 5: Migrate `src/core/legacy-cleanup.ts` (lines 277, 281, 413)**

```typescript
import { resolveOpenSpecDir } from './config.js';

// Replace each path.join(projectPath, 'openspec', ...) with:
const openspecDir = resolveOpenSpecDir(projectPath);
// then path.join(openspecDir, 'AGENTS.md'), path.join(openspecDir, 'project.md'), etc.
```

- [ ] **Step 6: Run full test suite**

```bash
pnpm test
```
Expected: all PASS

- [ ] **Step 7: Commit**

```bash
git add src/core/list.ts src/core/view.ts src/core/archive.ts src/core/specs-apply.ts src/core/legacy-cleanup.ts
git commit -m "refactor: migrate core files to use resolveOpenSpecDir()"
```

---

## Task 5: Migrate command files

**Files:**
- Modify: `src/commands/change.ts`
- Modify: `src/commands/validate.ts`
- Modify: `src/commands/schema.ts`
- Modify: `src/commands/workflow/instructions.ts`
- Modify: `src/commands/workflow/shared.ts`
- Modify: `src/commands/workflow/new-change.ts`

Same pattern. All use `process.cwd()` or a passed `projectRoot` as the base.

- [ ] **Step 1: Migrate `src/commands/change.ts` (lines 29, 98, 186)**

Each uses `process.cwd()` as root:
```typescript
import { resolveOpenSpecDir } from '../core/config.js';

// Replace each:
//   const changesPath = path.join(process.cwd(), 'openspec', 'changes');
// With:
const changesPath = path.join(resolveOpenSpecDir(process.cwd()), 'changes');
```

- [ ] **Step 2: Migrate `src/commands/validate.ts` (lines 133, 142, 200, 209)**

```typescript
import { resolveOpenSpecDir } from '../core/config.js';

// Replace each path.join(process.cwd(), 'openspec', ...) with resolveOpenSpecDir(process.cwd())
// E.g.:
//   const changeDir = path.join(process.cwd(), 'openspec', 'changes', id);
//   const file = path.join(process.cwd(), 'openspec', 'specs', id, 'spec.md');
// Becomes:
const openspecDir = resolveOpenSpecDir(process.cwd());
const changeDir = path.join(openspecDir, 'changes', id);
const file = path.join(openspecDir, 'specs', id, 'spec.md');
```

- [ ] **Step 3: Skip `src/commands/schema.ts` line 871**

**Do NOT migrate this path.** Line 871 reads `openspec/config.yaml` from the project root — this is the project-local config file that tells `resolveOpenSpecDir` where artifacts live. It must always be read from `path.join(projectRoot, 'openspec', 'config.yaml')`. Migrating it to use `resolveOpenSpecDir` would be circular (and would look for `config.yaml` inside the external artifact dir, which is the wrong location). Same exemption applies as the `config.yaml` reads in `init.ts`.

- [ ] **Step 4: Migrate `src/commands/workflow/instructions.ts` line 314**

```typescript
import { resolveOpenSpecDir } from '../../core/config.js';

// Replace:
//   const changeDir = path.join(projectRoot, 'openspec', 'changes', changeName);
// With:
const changeDir = path.join(resolveOpenSpecDir(projectRoot), 'changes', changeName);
```

- [ ] **Step 5: Migrate `src/commands/workflow/shared.ts` (lines 94, 131)**

```typescript
import { resolveOpenSpecDir } from '../../core/config.js';

// Replace:
//   const changesPath = path.join(projectRoot, 'openspec', 'changes');
//   const changePath = path.join(projectRoot, 'openspec', 'changes', changeName);
// With:
const openspecDir = resolveOpenSpecDir(projectRoot);
const changesPath = path.join(openspecDir, 'changes');
const changePath = path.join(openspecDir, 'changes', changeName);
```

- [ ] **Step 6: Migrate `src/commands/workflow/new-change.ts` line 51**

```typescript
import { resolveOpenSpecDir } from '../../core/config.js';

// Replace:
//   const changeDir = path.join(projectRoot, 'openspec', 'changes', name);
// With:
const changeDir = path.join(resolveOpenSpecDir(projectRoot), 'changes', name);
```

- [ ] **Step 7: Run full test suite**

```bash
pnpm test
```
Expected: all PASS

- [ ] **Step 8: Commit**

```bash
git add src/commands/change.ts src/commands/validate.ts src/commands/schema.ts src/commands/workflow/instructions.ts src/commands/workflow/shared.ts src/commands/workflow/new-change.ts
git commit -m "refactor: migrate command files to use resolveOpenSpecDir()"
```

---

## Task 6: Update `init.ts` and `update.ts` with `--dir` flag

**Files:**
- Modify: `src/core/init.ts`
- Modify: `src/core/update.ts`
- Modify: `src/commands/config.ts`

- [ ] **Step 1: Replace `OPENSPEC_DIR_NAME` usages in `src/core/update.ts` line 84**

```typescript
import { resolveOpenSpecDir } from './config.js';

// Replace:
//   const openspecPath = path.join(resolvedProjectPath, OPENSPEC_DIR_NAME);
// With:
const openspecPath = resolveOpenSpecDir(resolvedProjectPath);
```

Remove the `OPENSPEC_DIR_NAME` import if no longer needed.

- [ ] **Step 2: Replace `OPENSPEC_DIR_NAME` usages in `src/commands/config.ts` (lines 194, 616)**

```typescript
import { resolveOpenSpecDir } from '../core/config.js';

// Replace:
//   const openspecDir = path.join(projectDir, OPENSPEC_DIR_NAME);
// With:
const openspecDir = resolveOpenSpecDir(projectDir);
```

Remove `OPENSPEC_DIR_NAME` from the import.

- [ ] **Step 3: Update `src/core/init.ts` — replace `OPENSPEC_DIR_NAME` usages**

In `init.ts`, the `openspecDir` constant at line 107 is `OPENSPEC_DIR_NAME` ('openspec'), and `openspecPath` at line 108 is `path.join(projectPath, openspecDir)`. Replace the constant with `resolveOpenSpecDir`:

```typescript
import { resolveOpenSpecDir } from './config.js';
// Remove OPENSPEC_DIR_NAME from the import

// Replace:
//   const openspecDir = OPENSPEC_DIR_NAME;
//   const openspecPath = path.join(projectPath, openspecDir);
// With:
const openspecPath = resolveOpenSpecDir(projectPath);
```

Lines 691-692 read `config.yaml`/`config.yml` to check for existing config — these should stay as `path.join(projectPath, 'openspec', 'config.yaml')` since they are reading the project-local config, not artifact paths. Leave these unchanged.

- [ ] **Step 4: Add `--dir` flag to `openspec init` and conditional directory creation**

In `src/core/init.ts`, find `createDirectoryStructure` (around line 458). Add `dir` parameter and conditional logic:

```typescript
async function createDirectoryStructure(
  openspecPath: string,
  dir?: string  // external dir — when set, skip creating local specs/changes
): Promise<void> {
  // Always create openspecPath (the config holder)
  await FileSystemUtils.ensureDir(openspecPath);

  if (!dir) {
    // Local storage: create subdirs
    await FileSystemUtils.ensureDir(path.join(openspecPath, 'specs'));
    await FileSystemUtils.ensureDir(path.join(openspecPath, 'changes'));
    await FileSystemUtils.ensureDir(path.join(openspecPath, 'changes', 'archive'));
  }
  // When dir is set, emit warning if local subdirs already exist
  else {
    const localSpecsExist = fs.existsSync(path.join(openspecPath, 'specs'));
    const localChangesExist = fs.existsSync(path.join(openspecPath, 'changes'));
    if (localSpecsExist || localChangesExist) {
      console.warn(
        `Warning: Local specs/ and/or changes/ dirs exist but dir is set — ` +
        `artifact reads/writes will use ${dir}, not the local directories.`
      );
    }
  }
}
```

In the init command options, add `--dir`:
```typescript
.option('--dir <path>', 'External path for artifact storage (specs/, changes/)')
```

When `--dir` is provided:
1. Write `openspec/config.yaml` with `dir: <path>` (using `serializeConfig`)
2. Call `createDirectoryStructure(openspecPath, dirOption)` to skip local subdirs

- [ ] **Step 5: Run full test suite**

```bash
pnpm test
```
Expected: all PASS

- [ ] **Step 6: Commit**

```bash
git add src/core/init.ts src/core/update.ts src/commands/config.ts
git commit -m "feat: add --dir flag to openspec init; migrate init/update/config to use resolveOpenSpecDir()"
```

---

## Task 7: Add `openspec config set dir` subcommand

**Files:**
- Modify: `src/commands/config.ts`
- Modify: `test/commands/config.test.ts`

- [ ] **Step 1: Write failing tests**

Study `test/commands/config.test.ts` to understand how the existing `config set` tests are structured (they use `spawn` or `execSync` to run the CLI, or they call command handlers directly). Follow the same pattern.

```typescript
describe('config set dir', () => {
  let tempProjectDir: string;
  let originalEnv: NodeJS.ProcessEnv;
  let originalCwd: string;

  beforeEach(() => {
    tempProjectDir = fs.mkdtempSync(path.join(os.tmpdir(), 'openspec-config-dir-test-'));
    originalEnv = { ...process.env };
    originalCwd = process.cwd();
    process.env.XDG_CONFIG_HOME = path.join(tempProjectDir, 'xdg-config');
  });

  afterEach(() => {
    process.env = originalEnv;
    process.chdir(originalCwd);
    fs.rmSync(tempProjectDir, { recursive: true, force: true });
  });

  it('writes dir to global config when --global flag is used', async () => {
    process.chdir(tempProjectDir);
    // Invoke the config set dir command (follow existing test pattern for how commands are invoked)
    await runConfigSetDir('/absolute/path/to/external/openspec', { global: true });

    const globalConfigDir = path.join(tempProjectDir, 'xdg-config', 'openspec');
    const globalConfig = JSON.parse(
      fs.readFileSync(path.join(globalConfigDir, 'config.json'), 'utf-8')
    );
    expect(globalConfig.dir).toBe('/absolute/path/to/external/openspec');
  });

  it('writes dir to openspec/config.yaml when --project flag is used', async () => {
    const openspecDir = path.join(tempProjectDir, 'openspec');
    fs.mkdirSync(openspecDir, { recursive: true });
    fs.writeFileSync(path.join(openspecDir, 'config.yaml'), 'schema: spec-driven\n');
    process.chdir(tempProjectDir);

    await runConfigSetDir('/absolute/path/to/external/openspec', { project: true });

    const configContent = fs.readFileSync(path.join(openspecDir, 'config.yaml'), 'utf-8');
    expect(configContent).toContain('dir: /absolute/path/to/external/openspec');
  });

  it('defaults to --project when openspec/config.yaml exists', async () => {
    const openspecDir = path.join(tempProjectDir, 'openspec');
    fs.mkdirSync(openspecDir, { recursive: true });
    fs.writeFileSync(path.join(openspecDir, 'config.yaml'), 'schema: spec-driven\n');
    process.chdir(tempProjectDir);

    await runConfigSetDir('/absolute/path/to/external/openspec', {});

    const configContent = fs.readFileSync(path.join(openspecDir, 'config.yaml'), 'utf-8');
    expect(configContent).toContain('dir:');
  });

  it('defaults to --global when no openspec/config.yaml exists', async () => {
    process.chdir(tempProjectDir);

    await runConfigSetDir('/absolute/path/to/external/openspec', {});

    const globalConfigDir = path.join(tempProjectDir, 'xdg-config', 'openspec');
    const globalConfig = JSON.parse(
      fs.readFileSync(path.join(globalConfigDir, 'config.json'), 'utf-8')
    );
    expect(globalConfig.dir).toBe('/absolute/path/to/external/openspec');
  });
});
```

Replace `runConfigSetDir` with whatever invocation pattern the existing `config.test.ts` uses (direct function call, CLI spawn, etc.).
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
pnpm test test/commands/config.test.ts -- --grep "config set dir"
```

- [ ] **Step 3: Add `config set dir` subcommand in `src/commands/config.ts`**

Wire into the existing `config set` command:

```typescript
// In the config set handler, add dir as a known key:
if (key === 'dir') {
  const useProject = options.project ||
    (!options.global && fs.existsSync(path.join(process.cwd(), 'openspec', 'config.yaml')));

  if (useProject) {
    // Update openspec/config.yaml
    const configPath = path.join(process.cwd(), 'openspec', 'config.yaml');
    // Parse existing YAML, set dir field, write back
  } else {
    // Update global config JSON
    const globalConfig = getGlobalConfig();
    saveGlobalConfig({ ...globalConfig, dir: value });
  }
  return;
}
```

Add `--project` and `--global` flags to the `config set` command options.

- [ ] **Step 4: Run full test suite**

```bash
pnpm test
```
Expected: all PASS

- [ ] **Step 5: Commit**

```bash
git add src/commands/config.ts test/commands/config.test.ts
git commit -m "feat: add 'openspec config set dir' with --project/--global flags"
```

---

## Final verification

- [ ] **Build the project**

```bash
pnpm build
```
Expected: no TypeScript errors

- [ ] **Smoke test: init with external dir**

```bash
mkdir /tmp/test-project && cd /tmp/test-project
node /path/to/openspec/bin/openspec.js init --dir /tmp/external-specs
cat openspec/config.yaml  # should contain: dir: /tmp/external-specs
ls openspec/             # should NOT contain specs/ or changes/
```

- [ ] **Smoke test: default behavior unchanged**

```bash
mkdir /tmp/test-project2 && cd /tmp/test-project2
node /path/to/openspec/bin/openspec.js init
ls openspec/             # should contain specs/ and changes/
```

- [ ] **Final commit if anything was missed**

```bash
git add -p && git commit -m "fix: resolve any remaining openspec path migration issues"
```
