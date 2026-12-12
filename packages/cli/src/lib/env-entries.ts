/**
 * Validates KEY=VALUE entries and returns them in the order given, or
 * undefined when none were passed. label names their source in errors. Order is preserved because the server
 * keeps duplicates and the last occurrence of a key wins, matching shell
 * semantics. Server-managed variables (PATH, HOME, ...) cannot be
 * overridden; the server ignores colliding entries.
 */
export function parseEnvEntries(
  entries: string[],
  fail: (message: string) => never,
  label = '--env value',
): string[] | undefined {
  if (entries.length === 0) return undefined;
  for (const entry of entries) {
    const separator = entry.indexOf('=');
    if (separator <= 0) {
      fail(`Invalid ${label} ${JSON.stringify(entry)}; expected KEY=VALUE.`);
    }
    const key = entry.slice(0, separator);
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) {
      fail(`Invalid environment variable name ${JSON.stringify(key)}.`);
    }
  }
  return [...entries];
}
