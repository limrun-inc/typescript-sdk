import { EventEmitter } from 'events';
import type { DesktopPlatform } from './desktop-platform';
import { desktopRunCommand } from './desktop-run-command';

function fakeProcess(result: { exitCode: number }, kill = jest.fn()) {
  return Object.assign(Promise.resolve(result), {
    stdout: new EventEmitter(),
    stderr: new EventEmitter(),
    kill,
  });
}

function setup(platform: DesktopPlatform, argv: string[], flags: Record<string, unknown> = {}, json = false) {
  const Run = desktopRunCommand(platform);
  const client = { run: jest.fn(() => fakeProcess({ exitCode: 0 })) };
  const resolve = jest.fn(async () => ({ id: `${platform}_test`, client }));
  const outputJson = jest.fn();
  const command = Object.assign(Object.create(Run.prototype), {
    argv,
    parse: jest.fn(async () => ({ args: {}, flags })),
    setParsedFlags: jest.fn(),
    withAuth: async (run: () => Promise<void>) => run(),
    resolveMacosClient: platform === 'macos' ? resolve : jest.fn(),
    resolveWindowsClient: platform === 'windows' ? resolve : jest.fn(),
    isJsonEnabled: () => json,
    outputJson,
    error: (message: string, options?: { exit?: number }) => {
      throw Object.assign(new Error(message), { exit: options?.exit });
    },
  });
  return { Run, command, client, resolve, outputJson };
}

describe.each<DesktopPlatform>(['macos', 'windows'])('lim %s run', (platform) => {
  test('requires the remote command after --', async () => {
    const { command, resolve } = setup(platform, ['whoami']);
    await expect(command.run()).rejects.toThrow(/Separate the remote command with --/);
    expect(resolve).not.toHaveBeenCalled();
  });

  test('parses only the flags before --', async () => {
    const { Run, command } = setup(platform, ['--id', `${platform}_x`, '--', 'ls', '--id']);
    await command.run();
    expect(command.parse).toHaveBeenCalledWith(Run, ['--id', `${platform}_x`]);
  });

  test('runs a single argument as the whole command line', async () => {
    const { command, client } = setup(platform, ['--', 'echo $NAME | sort']);
    await command.run();
    expect(client.run).toHaveBeenCalledWith('echo $NAME | sort', {});
  });

  test('passes the working directory, environment and timeout', async () => {
    const { command, client } = setup(platform, ['--', 'pwd'], {
      cwd: 'src',
      env: ['A=1', 'B=x=y'],
      timeout: 30,
    });
    await command.run();
    expect(client.run).toHaveBeenCalledWith('pwd', {
      cwd: 'src',
      env: ['A=1', 'B=x=y'],
      timeoutSeconds: 30,
    });
  });

  test('rejects a malformed --env before reaching the instance', async () => {
    const { command, resolve } = setup(platform, ['--', 'pwd'], { env: ['NOVALUE'] });
    await expect(command.run()).rejects.toThrow(/expected KEY=VALUE/);
    expect(resolve).not.toHaveBeenCalled();
  });

  test('--json collects the output and exit code', async () => {
    const { command, client, outputJson } = setup(platform, ['--', 'hostname'], {}, true);
    const stdout = new EventEmitter();
    const finished = new Promise<{ exitCode: number }>((resolve) =>
      setImmediate(() => {
        stdout.emit('data', 'guest');
        resolve({ exitCode: 0 });
      }),
    );
    client.run.mockReturnValue(
      Object.assign(finished, { stdout, stderr: new EventEmitter(), kill: jest.fn() }) as never,
    );
    await command.run();
    expect(outputJson).toHaveBeenCalledWith({ exitCode: 0, stdout: 'guest\n', stderr: '' });
  });

  test.each(['SIGINT', 'SIGTERM'] as const)('%s ends the remote command', async (signal) => {
    const { command, client } = setup(platform, ['--', 'sleep', '60']);
    let finish!: () => void;
    const kill = jest.fn(async () => finish());
    const proc = Object.assign(
      new Promise<{ exitCode: number }>((resolve) => (finish = () => resolve({ exitCode: 0 }))),
      { stdout: new EventEmitter(), stderr: new EventEmitter(), kill },
    );
    client.run.mockReturnValue(proc as never);
    const running = command.run();
    await new Promise((resolve) => setImmediate(resolve));
    process.emit(signal);
    await running;
    expect(kill).toHaveBeenCalledTimes(1);
    expect(process.listenerCount('SIGINT')).toBe(0);
    expect(process.listenerCount('SIGTERM')).toBe(0);
  });

  test('exec is another name for run', () => {
    expect(desktopRunCommand(platform).aliases).toContain(`${platform}:exec`);
  });
});

test('macOS quotes each argument for the shell when given several', async () => {
  const { command, client } = setup('macos', ['--', 'printf', '%s\n', "it's"]);
  await command.run();
  expect(client.run).toHaveBeenCalledWith(`'printf' '%s\n' 'it'"'"'s'`, {});
});

test('Windows joins several words with spaces into one PowerShell command line', async () => {
  const { command, client } = setup('windows', ['--', 'dir', 'C:\\Users']);
  await command.run();
  expect(client.run).toHaveBeenCalledWith('dir C:\\Users', {});
});

test.each([
  ['has spaces', ['Get-ChildItem', 'C:\\Program Files']],
  ['is empty', ['Write-Output', '', 'x']],
])('Windows refuses several words when one %s, since joining would change it', async (_, words) => {
  const { command, resolve } = setup('windows', ['--', ...words]);
  await expect(command.run()).rejects.toThrow(/Pass the whole command as one argument/);
  expect(resolve).not.toHaveBeenCalled();
});

test.each([
  [3, 3],
  [256, 1],
  [3221225477, 5],
])('a Windows command that exits with %d makes this command exit with %d', async (exitCode, exit) => {
  const { command, client } = setup('windows', ['--', 'exit', String(exitCode)]);
  client.run.mockReturnValue(fakeProcess({ exitCode }));
  await expect(command.run()).rejects.toMatchObject({
    message: `Command failed with exit code ${exitCode}.`,
    exit,
  });
});
