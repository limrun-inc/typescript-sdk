// Writes release/package/package-lock.json, which oclif installs from. It holds the versions
// and hashes of pnpm-lock.yaml, and this stops when npm picks any other version.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import yaml from 'js-yaml';

const root = new URL('../../../', import.meta.url);
const release = new URL('../release/package/', import.meta.url);
const readYaml = (name) => yaml.loadAll(fs.readFileSync(new URL(name, root), 'utf8')).pop();
const readJson = (name) => JSON.parse(fs.readFileSync(new URL(name, release), 'utf8'));
const writeJson = (name, value) =>
  fs.writeFileSync(new URL(name, release), JSON.stringify(value, null, 2) + '\n');

const manifest = readJson('package.json');
delete manifest.devDependencies;
manifest.overrides = readYaml('pnpm-workspace.yaml').overrides;
writeJson('package.json', manifest);

// npm takes the versions from the node_modules folder that is already there.
execFileSync('npm', ['install', '--package-lock-only', '--ignore-scripts', '--no-audit', '--no-fund'], {
  cwd: release,
  stdio: 'inherit',
});

const npmLock = readJson('package-lock.json');
const locked = readYaml('pnpm-lock.yaml').packages;
// Built in this repository, so pnpm has no hash of the published package.
const ownPackages = ['@limrun/api', '@limrun/apple-auth', '@limrun/device-keys', '@limrun/play-auth'];
for (const [folder, entry] of Object.entries(npmLock.packages)) {
  const name = folder.split('node_modules/').pop();
  if (!name || ownPackages.includes(name)) continue;
  const match = locked[`${name}@${entry.version}`];
  if (!match) throw new Error(`pnpm-lock.yaml has no ${name}@${entry.version}`);
  entry.integrity = match.resolution.integrity;
}
writeJson('package-lock.json', npmLock);
