import fs from 'fs';
import os from 'os';
import path from 'path';
import { copyChanges } from './preview';

test('an update keeps the dates of files that did not change, and removes files that are gone', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lim-preview-'));
  const [source, target] = [path.join(root, 'source'), path.join(root, 'target')];
  try {
    for (const [folder, files] of [
      [source, { same: 'a', changed: 'new', 'sub/added': 'c' }],
      [target, { same: 'a', changed: 'old', 'gone/file': 'd' }],
    ] as const) {
      for (const [name, contents] of Object.entries(files)) {
        const file = path.join(folder, name);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, contents);
        // npm gives every file of a package the same date, long ago.
        fs.utimesSync(file, 1, 1);
      }
    }
    copyChanges(source, target);
    expect(fs.readdirSync(target).sort()).toEqual(['changed', 'same', 'sub']);
    expect(fs.readFileSync(path.join(target, 'changed'), 'utf8')).toBe('new');
    expect(fs.readFileSync(path.join(target, 'sub/added'), 'utf8')).toBe('c');
    expect(fs.statSync(path.join(target, 'same')).mtimeMs).toBe(1000);
    expect(fs.statSync(path.join(target, 'changed')).mtimeMs).toBeGreaterThan(1000);
  } finally {
    fs.rmSync(root, { recursive: true });
  }
});
