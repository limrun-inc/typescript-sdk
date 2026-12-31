import fs from 'fs';
import yaml from 'js-yaml';

// Parses the --action and --file inputs shared by `ios perform` and `android perform`.

export type PerformActionInput = {
  type: string;
  durationMs?: number;
  [key: string]: unknown;
};

export type PerformActionsResult = {
  results: Array<Record<string, unknown>>;
};

export const IPC_TIMEOUT_BUFFER_MS = 5_000;

function splitActionFields(raw: string): string[] {
  const fields: string[] = [];
  let current = '';
  let escaped = false;

  for (const char of raw) {
    if (escaped) {
      current += char;
      escaped = false;
      continue;
    }

    if (char === '\\') {
      escaped = true;
      continue;
    }

    if (char === ',') {
      fields.push(current);
      current = '';
      continue;
    }

    current += char;
  }

  if (escaped) {
    current += '\\';
  }

  fields.push(current);
  return fields;
}

/** Fields that are text whatever they look like: text=007123 types those six characters. */
const STRING_FIELDS = new Set(['text', 'key', 'url']);

function parseScalarValue(key: string, value: string): unknown {
  const trimmed = value.trim();
  const quoted = trimmed.startsWith('"') && trimmed.endsWith('"');
  if (STRING_FIELDS.has(key) && !quoted) return value;
  if (
    quoted ||
    (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
    (trimmed.startsWith('[') && trimmed.endsWith(']'))
  ) {
    try {
      return JSON.parse(trimmed);
    } catch {
      // Fall through to plain string parsing if this is not valid JSON.
    }
  }

  if (value === 'true') return true;
  if (value === 'false') return false;
  if (/^-?\d+(\.\d+)?$/.test(value)) return Number(value);
  return value;
}

function parseAction(raw: string, index: number): PerformActionInput {
  const action: Record<string, unknown> = {};

  for (const field of splitActionFields(raw)) {
    const trimmed = field.trim();
    if (!trimmed) continue;

    const equalsIndex = trimmed.indexOf('=');
    if (equalsIndex === -1) {
      throw new Error(`Action ${index + 1} field "${trimmed}" must use key=value syntax`);
    }

    const key = trimmed.slice(0, equalsIndex).trim();
    const value = trimmed.slice(equalsIndex + 1);
    if (!key) {
      throw new Error(`Action ${index + 1} contains an empty key`);
    }

    action[key] = parseScalarValue(key, value);
  }

  if (typeof action.type !== 'string' || action.type.length === 0) {
    throw new Error(`Action ${index + 1} must include type=<action-name>`);
  }

  return action as PerformActionInput;
}

function parseActionsDocument(raw: string, source: string): PerformActionInput[] {
  let parsed: unknown;

  try {
    parsed = yaml.load(raw);
  } catch (error) {
    throw new Error(`Failed to parse actions from ${source}: ${(error as Error).message}`);
  }

  if (!Array.isArray(parsed)) {
    throw new Error(`Actions in ${source} must be an array`);
  }

  for (const [index, action] of parsed.entries()) {
    if (!action || typeof action !== 'object' || typeof (action as { type?: unknown }).type !== 'string') {
      throw new Error(`Action at index ${index} in ${source} must be an object with a string "type" field`);
    }
  }

  return parsed as PerformActionInput[];
}

function parseActions(rawActions: string[]): PerformActionInput[] {
  if (rawActions.length === 0) {
    throw new Error('Provide at least one --action flag');
  }

  return rawActions.map((rawAction, index) => parseAction(rawAction, index));
}

export async function readActions(flags: {
  action?: string[];
  file?: string;
}): Promise<PerformActionInput[]> {
  const hasInlineActions = (flags.action?.length ?? 0) > 0;
  const hasFile = typeof flags.file === 'string';

  if (!hasInlineActions && !hasFile) {
    throw new Error('Provide either at least one --action flag or --file');
  }

  if (hasInlineActions && hasFile) {
    throw new Error('Use either --action or --file, not both');
  }

  if (hasInlineActions) {
    return parseActions(flags.action!);
  }

  const raw = await fs.promises.readFile(flags.file!, 'utf-8');
  return parseActionsDocument(raw, flags.file!);
}

export function estimateTimeoutMs(actions: PerformActionInput[], overrideTimeoutMs?: number): number {
  if (overrideTimeoutMs !== undefined) {
    return overrideTimeoutMs;
  }

  const waitMs = actions.reduce((total, action) => {
    if (action.type !== 'wait' || typeof action.durationMs !== 'number') {
      return total;
    }

    return total + Math.max(0, action.durationMs);
  }, 0);

  return 30_000 + waitMs + actions.length * 2_000;
}
