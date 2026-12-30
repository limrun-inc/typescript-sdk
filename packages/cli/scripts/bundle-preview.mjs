// Copies what `lim preview` builds from into the package, so it always fits this version of `lim`.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'preview');
const target = path.resolve(root, '..', 'packages', 'cli', 'dist', 'preview');
const parts = ['Package.swift', 'Runtime', 'Scripts', 'Sources', 'Web', 'usage.txt'];

const files = execFileSync('git', ['ls-files', '-z', '--', ...parts], { cwd: root, encoding: 'utf8' })
  .split('\0')
  .filter((file) => file && fs.existsSync(path.join(root, file)));
fs.rmSync(target, { recursive: true, force: true });
const digest = createHash('sha256');
for (const file of files) {
  fs.mkdirSync(path.dirname(path.join(target, file)), { recursive: true });
  fs.copyFileSync(path.join(root, file), path.join(target, file));
  digest.update(`${file}\0`).update(fs.readFileSync(path.join(root, file)));
}
fs.writeFileSync(path.join(target, 'digest'), digest.digest('hex'));
