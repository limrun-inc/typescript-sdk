// Copies the Limrun agent skills into the package, so `lim` installs and compares
// the ones that match its own commands, without the network. A copy that is already
// there stays; delete bundled-skills/ to fetch the latest release of the skills.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repository = 'https://github.com/limrun-inc/skills.git';
const target = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'bundled-skills');

const source = path.join(target, 'source.json');

if (!fs.existsSync(source)) {
  const checkout = fs.mkdtempSync(path.join(os.tmpdir(), 'lim-bundle-skills-'));
  try {
    const [newest] = execFileSync(
      'git',
      ['ls-remote', '--refs', '--tags', '--sort=-v:refname', repository, 'v*'],
      { encoding: 'utf8' },
    ).split('\n');
    const ref = newest.split('\t')[1];
    const tag = ref.replace('refs/tags/', '');
    execFileSync(
      'git',
      [
        '-c',
        'advice.detachedHead=false',
        'clone',
        '--quiet',
        '--depth',
        '1',
        '--branch',
        tag,
        repository,
        checkout,
      ],
      { stdio: 'inherit' },
    );
    const commit = execFileSync('git', ['-C', checkout, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
    // A copy that stopped halfway can hold files of another release.
    fs.rmSync(target, { recursive: true, force: true });
    fs.cpSync(path.join(checkout, 'skills'), path.join(target, 'skills'), { recursive: true });
    fs.copyFileSync(path.join(checkout, 'catalog.json'), path.join(target, 'catalog.json'));
    // Written last: it marks the copy as complete.
    fs.writeFileSync(source, `${JSON.stringify({ ref, commit }, null, 2)}\n`);
  } finally {
    fs.rmSync(checkout, { recursive: true, force: true });
  }
}
