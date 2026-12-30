// Copies the Limrun agent skills into the package, so `lim` installs and compares
// the ones that match its own commands, without the network. A copy that is already
// there stays; delete bundled-skills/ to fetch the current ones.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repository = 'https://github.com/limrun-inc/skills.git';
const target = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'bundled-skills');

if (!fs.existsSync(target)) {
  const checkout = fs.mkdtempSync(path.join(os.tmpdir(), 'lim-bundle-skills-'));
  try {
    execFileSync('git', ['clone', '--quiet', '--depth', '1', repository, checkout], { stdio: 'inherit' });
    const commit = execFileSync('git', ['-C', checkout, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
    const { version } = JSON.parse(fs.readFileSync(path.join(checkout, 'distribution.json'), 'utf8'));
    const staging = path.join(checkout, 'bundled-skills');
    fs.mkdirSync(staging);
    fs.cpSync(path.join(checkout, 'skills'), path.join(staging, 'skills'), { recursive: true });
    fs.copyFileSync(path.join(checkout, 'catalog.json'), path.join(staging, 'catalog.json'));
    fs.writeFileSync(
      path.join(staging, 'source.json'),
      `${JSON.stringify({ ref: `refs/tags/v${version}`, commit }, null, 2)}\n`,
    );
    fs.cpSync(staging, target, { recursive: true });
  } finally {
    fs.rmSync(checkout, { recursive: true, force: true });
  }
}
