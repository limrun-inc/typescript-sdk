/**
 * Reads --label and --reuse-if-exists of a create command. A label that is not `key=value` is left
 * out. The labels that remain can match an instance of someone else, so nothing is reused then,
 * unless --name picks the instance.
 */
export function labelsAndReuse(
  flags: { label?: string[] | undefined; name?: string | undefined; 'reuse-if-exists': boolean },
  warn: (line: string) => void,
): { labels: Record<string, string> | undefined; reuseIfExists: true | undefined } {
  const given = flags.label ?? [];
  const valid = given.filter((label) => label.indexOf('=') > 0);
  for (const label of given) {
    if (!valid.includes(label)) warn(`Ignored --label "${label}": use key=value.`);
  }
  let reuseIfExists = flags['reuse-if-exists'];
  if (reuseIfExists && valid.length < given.length && !flags.name) {
    warn('Creating a new instance: --reuse-if-exists needs every --label to be valid.');
    reuseIfExists = false;
  }
  const pairs = valid.map((label) => {
    const eqIdx = label.indexOf('=');
    return [label.slice(0, eqIdx), label.slice(eqIdx + 1)] as const;
  });
  return {
    labels: pairs.length > 0 ? Object.fromEntries(pairs) : undefined,
    reuseIfExists: reuseIfExists || undefined,
  };
}
