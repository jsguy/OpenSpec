import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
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

  it('returns global config dir when global config has absolute dir', () => {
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
      JSON.stringify({ dir: '../relative-path/openspec' })
    );

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const result = resolveOpenSpecDir(tempDir);
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('../relative-path/openspec')
    );
    warnSpy.mockRestore();

    expect(result).toBe(path.join(tempDir, 'openspec'));
  });
});
