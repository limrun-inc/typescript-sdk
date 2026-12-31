import Table from 'cli-table3';

export function renderTable(headers: string[], rows: string[][]): string {
  const table = new Table({
    head: headers,
    style: { head: ['cyan'] },
  });
  for (const row of rows) {
    table.push(row);
  }
  return table.toString();
}

/** Reads `key=value` labels. One in another form is left out, and `warn` says so. */
export function parseLabels(
  labels: string[] | undefined,
  warn: (line: string) => void,
): Record<string, string> | undefined {
  if (!labels || labels.length === 0) return undefined;
  const result: Record<string, string> = {};
  for (const l of labels) {
    const eqIdx = l.indexOf('=');
    if (eqIdx < 1) {
      warn(`Ignored --label "${l}": use key=value.`);
      continue;
    }
    result[l.slice(0, eqIdx)] = l.slice(eqIdx + 1);
  }
  return result;
}
