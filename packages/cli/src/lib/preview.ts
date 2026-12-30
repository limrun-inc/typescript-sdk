import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawn, spawnSync, type StdioOptions } from 'child_process';

/** What scripts/bundle-preview.mjs put into the package. */
const BUNDLE = path.join(__dirname, '..', 'preview');
/** Names the contents of the bundle, and after a build what was built from it. */
const DIGEST = 'digest';
/** Where the preview is built. It keeps the Swift compiler and earlier builds between versions of lim. */
const HOME = path.join(os.homedir(), '.lim', 'preview');

/** Whether the preview was built from exactly what this version of lim has. */
export function isPreviewBuilt(): boolean {
  const built = path.join(HOME, DIGEST);
  return fs.existsSync(built) && fs.readFileSync(built).equals(fs.readFileSync(path.join(BUNDLE, DIGEST)));
}

export function hasSwiftCompiler(): boolean {
  return spawnSync(path.join(HOME, 'Scripts', 'setup.sh'), ['--check']).status === 0;
}

/** Downloads the Swift compiler when it is missing, and builds the preview. */
export async function buildPreview(): Promise<number> {
  fs.mkdirSync(HOME, { recursive: true });
  for (const part of fs.readdirSync(BUNDLE)) {
    if (part !== DIGEST) copyChanges(path.join(BUNDLE, part), path.join(HOME, part));
  }
  // Agents may run several commands at once, and only one of them can build. What a command prints on
  // its standard output is for whoever reads the app's screen.
  const status = await run(
    '/usr/bin/lockf',
    ['-k', path.join(HOME, 'lock'), '/bin/zsh', '-c', 'Scripts/setup.sh && Scripts/build.sh'],
    { cwd: HOME, stdio: ['ignore', 2, 2] },
  );
  if (status === 0) fs.copyFileSync(path.join(BUNDLE, DIGEST), path.join(HOME, DIGEST));
  return status;
}

/** Runs a command of the preview, such as `serve` or `tap`, and returns its exit code. */
export function runPreview(args: string[]): Promise<number> {
  return run(path.join(HOME, '.build', 'bin', 'swiftui-web'), args, { stdio: 'inherit' });
}

/**
 * Makes `target` the same as `source`. Files that did not change keep their dates, because the build
 * goes by those to find what it has to build again.
 */
export function copyChanges(source: string, target: string): void {
  if (!fs.statSync(source).isDirectory()) {
    const contents = fs.readFileSync(source);
    if (fs.existsSync(target) && fs.readFileSync(target).equals(contents)) return;
    fs.writeFileSync(target, contents, { mode: fs.statSync(source).mode });
    return;
  }
  fs.mkdirSync(target, { recursive: true });
  const names = fs.readdirSync(source);
  for (const name of fs.readdirSync(target)) {
    if (!names.includes(name)) fs.rmSync(path.join(target, name), { recursive: true });
  }
  for (const name of names) copyChanges(path.join(source, name), path.join(target, name));
}

async function run(
  command: string,
  args: string[],
  options: { cwd?: string; stdio: StdioOptions },
): Promise<number> {
  const child = spawn(command, args, options);
  // Ctrl-C reaches the child too. This process waits for it, so that the prompt comes back last.
  const wait = () => {};
  const stop = () => child.kill('SIGTERM');
  process.on('SIGINT', wait);
  process.on('SIGTERM', stop);
  try {
    return await new Promise<number>((resolve, reject) => {
      child.once('error', reject);
      child.once('close', (code, signal) => resolve(code ?? 128 + os.constants.signals[signal!]));
    });
  } finally {
    process.off('SIGINT', wait);
    process.off('SIGTERM', stop);
  }
}
