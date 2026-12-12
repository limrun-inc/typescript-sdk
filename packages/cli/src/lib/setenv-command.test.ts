import { setenvCommand } from './setenv-command';

function setup(
  platform: 'xcode' | 'gradle' | 'macos' | 'windows',
  argv: string[],
  flags: Record<string, unknown> = {},
) {
  const Setenv = setenvCommand(platform);
  const client = {
    setEnv: jest.fn(async () => ['TOKEN']),
    getEnv: jest.fn(async () => ['A', 'B']),
  };
  const id = `${platform}_test`;
  const outputResult = jest.fn();
  const command = Object.assign(Object.create(Setenv.prototype), {
    parse: jest.fn(async () => ({ argv, flags })),
    setParsedFlags: jest.fn(),
    withAuth: async (run: () => Promise<void>) => run(),
    resolveBuildToolClient: jest.fn(async () => ({ target: { id }, client })),
    resolvePlatformClient: jest.fn(async () => ({ id, client })),
    outputResult,
    error: (message: string) => {
      throw new Error(message);
    },
  });
  return { command, client, outputResult };
}

describe.each(['xcode', 'gradle', 'macos', 'windows'] as const)('lim %s setenv', (platform) => {
  test('sends the variables, unset names and clear', async () => {
    const { command, client, outputResult } = setup(platform, ['TOKEN=a=b'], { unset: ['OLD'], clear: true });
    await command.run();
    expect(client.setEnv).toHaveBeenCalledWith({ set: ['TOKEN=a=b'], unset: ['OLD'], clear: true });
    expect(outputResult).toHaveBeenCalledWith(
      { instanceId: `${platform}_test`, names: ['TOKEN'] },
      `Variables on ${platform}_test: TOKEN`,
    );
  });

  test('lists the names without arguments', async () => {
    const { command, client } = setup(platform, []);
    await command.run();
    expect(client.getEnv).toHaveBeenCalled();
    expect(client.setEnv).not.toHaveBeenCalled();
  });

  test('rejects a malformed entry or name before reaching the instance', async () => {
    for (const [argv, flags] of [
      [['NOVALUE'], {}],
      [[], { unset: ['1BAD'] }],
    ] as const) {
      const { command, client } = setup(platform, [...argv], flags);
      await expect(command.run()).rejects.toThrow(
        /Invalid variable "NOVALUE"; expected KEY=VALUE|Invalid environment variable name/,
      );
      expect(client.setEnv).not.toHaveBeenCalled();
    }
  });
});

test('build sandboxes resolve an existing instance instead of creating one', async () => {
  const { command } = setup('xcode', ['A=1']);
  await command.run();
  expect(command.resolveBuildToolClient).toHaveBeenCalledWith('xcode', undefined, 'existing');
});
