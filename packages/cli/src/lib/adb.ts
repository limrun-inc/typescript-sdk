/** The exit code `android connect` uses when adb cannot be started, as shells do for a missing command. */
export const ADB_NOT_FOUND_EXIT = 127;

/** Whether starting the ADB tunnel failed because the adb binary is missing or cannot be run. */
export function isAdbNotFound(err: unknown): boolean {
  const code = (err as NodeJS.ErrnoException | undefined)?.code;
  return code === 'ENOENT' || code === 'EACCES';
}

/** What to tell the user when the ADB tunnel could not start because adb is missing. */
export function adbNotFoundMessage(adbPath: string): string {
  const where = adbPath === 'adb' ? 'on your PATH' : `at ${adbPath}`;
  return `adb was not found ${where}, so no ADB tunnel was started. Install Android platform-tools or pass --adb-path to use one.`;
}
