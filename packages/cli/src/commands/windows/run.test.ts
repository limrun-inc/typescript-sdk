import WindowsRun from './run';

function setup(argv: string[], flags: Record<string, unknown> = {}, json = false) {
  const client = {
    exec: jest.fn().mockResolvedValue({ exitCode: 0, stdout: 'out\r\n', stderr: '' }),
  };
  const resolveWindowsClient = jest.fn(async () => ({ id: 'windows_test', client }));
  const outputJson = jest.fn();
  const command = Object.assign(Object.create(WindowsRun.prototype), {
    argv,
    parse: jest.fn(async () => ({ args: {}, flags: { shell: 'powershell', ...flags } })),
    setParsedFlags: jest.fn(),
    withAuth: async (run: () => Promise<void>) => run(),
    resolveWindowsClient,
    isJsonEnabled: () => json,
    outputJson,
    error: (message: string, options?: { exit?: number }) => {
      throw Object.assign(new Error(message), { exit: options?.exit });
    },
  });
  return { command, client, resolveWindowsClient, outputJson };
}

beforeEach(() => {
  jest.spyOn(process.stdout, 'write').mockReturnValue(true);
  jest.spyOn(process.stderr, 'write').mockReturnValue(true);
});

afterEach(() => jest.restoreAllMocks());

test('requires the remote command after --', async () => {
  const { command, resolveWindowsClient } = setup(['Get-Date']);
  await expect(command.run()).rejects.toThrow(/Separate the remote command with --/);
  expect(resolveWindowsClient).not.toHaveBeenCalled();
});

test('joins the words after -- into one command line for the chosen shell', async () => {
  const { command, client } = setup(['--shell', 'cmd', '--timeout', '30', '--', 'dir', 'C:\\Users'], {
    shell: 'cmd',
    timeout: 30,
  });
  await command.run();
  expect(command.parse).toHaveBeenCalledWith(WindowsRun, ['--shell', 'cmd', '--timeout', '30']);
  expect(client.exec).toHaveBeenCalledWith('dir C:\\Users', { shell: 'cmd', timeoutSeconds: 30 });
  expect(process.stdout.write).toHaveBeenCalledWith('out\r\n');
});

test('passes one argument as the whole command line', async () => {
  const { command, client } = setup(['--', 'Get-ChildItem "C:\\Program Files"']);
  await command.run();
  expect(client.exec).toHaveBeenCalledWith('Get-ChildItem "C:\\Program Files"', { shell: 'powershell' });
});

test.each([
  ['has spaces', ['Get-ChildItem', 'C:\\Program Files']],
  ['is empty', ['Write-Output', '', 'x']],
])('refuses several words when one %s, since joining would change it', async (_, words) => {
  const { command, client } = setup(['--', ...words]);
  await expect(command.run()).rejects.toThrow(/Pass the whole command as one argument/);
  expect(client.exec).not.toHaveBeenCalled();
});

test.each([
  [3, 3],
  [256, 1],
  [3221225477, 5],
  [-1, 255],
])('a command that exits with %d makes this command exit with %d', async (exitCode, exit) => {
  const { command, client } = setup(['--', 'exit', String(exitCode)]);
  client.exec.mockResolvedValue({ exitCode, stdout: '', stderr: 'failed\r\n' });
  await expect(command.run()).rejects.toMatchObject({
    message: `Command failed with exit code ${exitCode}.`,
    exit,
  });
  expect(process.stderr.write).toHaveBeenCalledWith('failed\r\n');
});

test('--json prints the result and keeps a failing exit code', async () => {
  const { command, client, outputJson } = setup(['--', 'exit', '2'], {}, true);
  const result = { exitCode: 2, stdout: '', stderr: 'nope\r\n' };
  client.exec.mockResolvedValue(result);
  await expect(command.run()).rejects.toMatchObject({ oclif: { exit: 2 } });
  expect(outputJson).toHaveBeenCalledWith(result);
  expect(process.stderr.write).not.toHaveBeenCalled();
});
