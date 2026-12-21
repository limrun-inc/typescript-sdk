import fs from 'fs';
import os from 'os';
import path from 'path';

import { applySkillDirectoryCopy } from './skills';

describe('applySkillDirectoryCopy', () => {
  let root: string;
  let source: string;
  let target: string;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'lim-skills-'));
    source = path.join(root, 'source');
    target = path.join(root, '.agents', 'skills', 'limrun-xcode');
    fs.mkdirSync(path.join(source, 'references'), { recursive: true });
    fs.writeFileSync(path.join(source, 'SKILL.md'), 'new skill\n');
    fs.writeFileSync(path.join(source, 'references', 'build.md'), 'build\n');
  });

  afterEach(() => {
    jest.restoreAllMocks();
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('installs a skill where Windows refuses to rename freshly written directories', () => {
    jest.spyOn(fs, 'renameSync').mockImplementation((from, to) => {
      throw Object.assign(new Error(`EPERM: operation not permitted, rename '${from}' -> '${to}'`), {
        code: 'EPERM',
      });
    });

    applySkillDirectoryCopy(source, target);

    expect(fs.readFileSync(path.join(target, 'SKILL.md'), 'utf8')).toBe('new skill\n');
    expect(fs.readFileSync(path.join(target, 'references', 'build.md'), 'utf8')).toBe('build\n');
    expect(fs.readdirSync(path.dirname(target))).toEqual(['limrun-xcode']);
  });

  it('replaces an existing skill without keeping its stale files', () => {
    fs.mkdirSync(target, { recursive: true });
    fs.writeFileSync(path.join(target, 'SKILL.md'), 'old skill\n');
    fs.writeFileSync(path.join(target, 'removed.md'), 'gone\n');

    applySkillDirectoryCopy(source, target);

    expect(fs.readdirSync(target).sort()).toEqual(['SKILL.md', 'references']);
    expect(fs.readFileSync(path.join(target, 'SKILL.md'), 'utf8')).toBe('new skill\n');
    expect(fs.readdirSync(path.dirname(target))).toEqual(['limrun-xcode']);
  });
});
