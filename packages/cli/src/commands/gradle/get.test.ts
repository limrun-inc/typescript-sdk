import GradleGet from './get';

async function run(status: Record<string, unknown>) {
  const output = jest.fn();
  const command = Object.assign(Object.create(GradleGet.prototype), {
    parse: async () => ({ args: { id: 'gradle_test' }, flags: {} }),
    setParsedFlags: jest.fn(),
    requestedInstanceId: (id?: string) => id,
    resolveGradleTarget: (id: string) => ({ id }),
    withAuth: async (fn: () => Promise<void>) => fn(),
    outputTable: jest.fn(),
    output,
  });
  const get = jest
    .fn()
    .mockResolvedValue({ metadata: { id: 'gradle_test' }, spec: { region: 'us-east1' }, status });
  Object.defineProperty(command, 'client', { value: { gradleInstances: { get } } });
  await command.run();
  return output;
}

test('says why an instance ended', async () => {
  const output = await run({ state: 'terminated', terminationReason: 'OutOfMemory' });
  expect(output).toHaveBeenCalledWith('Termination Reason: OutOfMemory');
});

test('prints no reason for a running instance', async () => {
  expect(await run({ state: 'ready' })).not.toHaveBeenCalled();
});
