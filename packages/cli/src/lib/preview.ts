import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawn, spawnSync, type SpawnOptions } from 'child_process';

/** What scripts/bundle-preview.mjs put into the package. */
const BUNDLE = path.join(__dirname, '..', '..', 'dist', 'preview');
/** Where the preview is built. It keeps the Swift compiler and earlier builds between versions of lim. */
const PREVIEW_HOME = path.join(os.homedir(), '.lim', 'preview');

export function previewUsage(): string {
  return fs.readFileSync(path.join(BUNDLE, 'usage.txt'), 'utf8');
}

/** Whether the preview was built from exactly what this version of lim has. */
export function isPreviewBuilt(): boolean {
  const built = path.join(PREVIEW_HOME, 'digest');
  return fs.existsSync(built) && fs.readFileSync(built).equals(fs.readFileSync(path.join(BUNDLE, 'digest')));
}

export function hasSwiftCompiler(): boolean {
  return spawnSync(path.join(BUNDLE, 'Scripts', 'setup.sh'), ['--check', PREVIEW_HOME]).status === 0;
}

/** Downloads the Swift compiler when it is missing, and builds the preview. Returns the exit code. */
export function buildPreview(): Promise<number> {
  fs.mkdirSync(PREVIEW_HOME, { recursive: true });
  // Agents may run several commands at once, and only one of them can build. What a command prints on
  // its standard output is for whoever reads the app's screen.
  return run(
    '/usr/bin/lockf',
    ['-k', path.join(PREVIEW_HOME, 'lock'), path.join(BUNDLE, 'Scripts', 'install.sh'), PREVIEW_HOME],
    // A group of its own, so that a signal also stops the downloads and compilers it started.
    { stdio: ['ignore', 2, 2], detached: true },
  );
}

/** Runs a command of the preview, such as `serve` or `tap`, and returns its exit code. */
export function runPreview(args: string[]): Promise<number> {
  return run(path.join(PREVIEW_HOME, '.build', 'bin', 'swiftui-web'), args, { stdio: 'inherit' });
}

async function run(command: string, args: string[], options: SpawnOptions): Promise<number> {
  const child = spawn(command, args, options);
  let stoppedBy: NodeJS.Signals | undefined;
  const forward = (signal: NodeJS.Signals) => {
    stoppedBy = signal;
    if (options.detached && child.pid) process.kill(-child.pid, signal);
    else child.kill(signal);
  };
  const signals = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const;
  for (const signal of signals) process.on(signal, forward);
  try {
    return await new Promise<number>((resolve, reject) => {
      child.once('error', reject);
      child.once('close', (code, signal) => {
        const ended = stoppedBy ?? signal;
        resolve(ended ? 128 + os.constants.signals[ended] : code!);
      });
    });
  } finally {
    for (const signal of signals) process.off(signal, forward);
  }
}
