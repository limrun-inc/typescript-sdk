import WindowsGet from './get';

function setup(spec: Record<string, unknown>, status: Record<string, unknown> = { state: 'ready' }) {
  const output = jest.fn();
  const command = Object.assign(Object.create(WindowsGet.prototype), {
    parse: async () => ({ args: { id: 'windows_test' }, flags: {} }),
    setParsedFlags: jest.fn(),
    requestedInstanceId: (id?: string) => id,
    resolveWindowsTarget: (id: string) => ({ id }),
    withAuth: async (run: () => Promise<void>) => run(),
    consoleStreamUrl: () => 'https://console.example/stream/windows_test',
    outputTable: jest.fn(),
    output,
  });
  const get = jest.fn().mockResolvedValue({
    metadata: { id: 'windows_test' },
    spec: { region: 'eu-central1', ...spec },
    status,
  });
  Object.defineProperty(command, 'client', { value: { windowsInstances: { get } } });
  return { command, output };
}

test('shows the managed proxy and the country it exits in', async () => {
  const { command, output } = setup({ residentialProxy: true, proxyCountry: 'DE' });
  await command.run();
  expect(output).toHaveBeenCalledWith('Proxy: managed, run by Limrun (all traffic), exits in DE');
});

test('shows a saved proxy with what it carries', async () => {
  const { command, output } = setup({ proxy: { id: 'proxy_1', name: 'mine', domains: ['example.com'] } });
  await command.run();
  expect(output).toHaveBeenCalledTimes(1);
  expect(output.mock.calls[0][0]).toMatch(/^Proxy: mine \(.*example\.com/);
});

test('shows no proxy line for an instance that connects directly', async () => {
  const { command, output } = setup({});
  await command.run();
  expect(output).not.toHaveBeenCalled();
});

test('keeps the diagnosis after an asynchronous create fails', async () => {
  const { command, output } = setup(
    { residentialProxy: true },
    {
      state: 'terminated',
      terminationReason: 'ProxyFailed',
      errorMessage: 'The proxy rejected authentication.',
    },
  );
  await command.run();
  expect(output).toHaveBeenCalledWith('The proxy rejected authentication.');
});
