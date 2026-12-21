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

  // Windows refuses to rename a directory while another process holds a
  // handle inside it, as antivirus does on files that were just written.
  function refuseRenamingStagedCopy(): void {
    const rename = fs.renameSync.bind(fs);
    jest.spyOn(fs, 'renameSync').mockImplementation((from, to) => {
      if (path.basename(String(from)).includes('.tmp-')) {
        throw Object.assign(new Error(`EPERM: operation not permitted, rename '${from}' -> '${to}'`), {
          code: 'EPERM',
        });
      }
      rename(from, to);
    });
  }

  it('installs a skill when Windows refuses to rename the staged copy', () => {
    refuseRenamingStagedCopy();

    applySkillDirectoryCopy(source, target);

    expect(fs.readFileSync(path.join(target, 'SKILL.md'), 'utf8')).toBe('new skill\n');
    expect(fs.readFileSync(path.join(target, 'references', 'build.md'), 'utf8')).toBe('build\n');
    expect(fs.readdirSync(path.dirname(target))).toEqual(['limrun-xcode']);
  });

  it('replaces an existing skill when Windows refuses to rename the staged copy', () => {
    fs.mkdirSync(target, { recursive: true });
    fs.writeFileSync(path.join(target, 'SKILL.md'), 'old skill\n');
    fs.writeFileSync(path.join(target, 'removed.md'), 'gone\n');
    refuseRenamingStagedCopy();

    applySkillDirectoryCopy(source, target);

    expect(fs.readdirSync(target).sort()).toEqual(['SKILL.md', 'references']);
    expect(fs.readFileSync(path.join(target, 'SKILL.md'), 'utf8')).toBe('new skill\n');
    expect(fs.readdirSync(path.dirname(target))).toEqual(['limrun-xcode']);
  });
});
