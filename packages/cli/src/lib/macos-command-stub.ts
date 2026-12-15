import type { MacosClient } from '@limrun/api/resources/macos-instances-helpers';
import { macosCommand } from './daemon';

type MockClient = Record<string, unknown>;

/** The calls each mocked method of `client` got since the last clear, by method name. */
function recordedCalls(client: MockClient): Record<string, unknown[][]> {
  const calls: Record<string, unknown[][]> = {};
  for (const [name, fn] of Object.entries(client)) {
    if (jest.isMockFunction(fn) && fn.mock.calls.length) calls[name] = [...fn.mock.calls];
  }
  return calls;
}

function clearCalls(client: MockClient): void {
  for (const fn of Object.values(client)) if (jest.isMockFunction(fn)) fn.mockClear();
}

/** A value as it arrives after the daemon's JSON-lines hop. */
function overJson(value: unknown): unknown {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}

/**
 * Stands in for `BaseCommand.runMacosCommand` in command tests. It runs each call through the
 * daemon's `macosCommand` and through the command's direct path against the same mock client, and
 * fails unless both make the same client calls and return the same JSON. The mock keeps only the
 * direct path's calls, so tests assert on them as before.
 */
export function stubRunMacosCommand(client: MockClient, id = 'macos_test') {
  return jest.fn(
    async (
      _providedId: string | undefined,
      command: string,
      args: unknown[],
      direct: (client: MacosClient) => Promise<unknown>,
    ) => {
      clearCalls(client);
      const overDaemon = overJson(await macosCommand(client as unknown as MacosClient, command, args));
      const daemonCalls = recordedCalls(client);
      clearCalls(client);
      const result = await direct(client as unknown as MacosClient);
      expect(recordedCalls(client)).toEqual(daemonCalls);
      expect(overDaemon).toEqual(overJson(result));
      return { id, result };
    },
  );
}
