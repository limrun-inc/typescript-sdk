import { execFile } from 'child_process';

/**
 * Whether the adb binary at `adbPath`, a path or a name looked up on PATH, can be started. Only a
 * missing or non-executable binary counts as unavailable: an adb that starts but fails or hangs is
 * left for the ADB tunnel to report.
 */
export function adbAvailable(adbPath: string): Promise<boolean> {
  return new Promise((resolve) => {
    execFile(adbPath, ['version'], { timeout: 10_000 }, (err) => {
      const code = (err as NodeJS.ErrnoException | null)?.code;
      resolve(code !== 'ENOENT' && code !== 'EACCES');
    });
  });
}

/** The error shown when an ADB tunnel was asked for but adb cannot be started. */
export function adbMissingMessage(adbPath: string): string {
  const where = adbPath === 'adb' ? 'on your PATH' : `at ${adbPath}`;
  return `adb was not found ${where}. The ADB tunnel needs it: install Android platform-tools or pass --adb-path.`;
}
