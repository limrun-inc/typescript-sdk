import fs from 'fs';
import os from 'os';
import path from 'path';

// The session's files live under the home folder, which daemon.ts reads when it loads.
const home = fs.mkdtempSync(path.join('/tmp', 'lim-'));
jest.spyOn(os, 'homedir').mockReturnValue(home);
const createInstanceClient = jest.fn();
jest.mock('@limrun/api', () => ({ __esModule: true, Ios: { createInstanceClient } }));

afterAll(() => fs.rmSync(home, { recursive: true, force: true }));

test('a session whose client gave up reconnecting gets a new client', async () => {
  const { saveState, startDaemonServer, isDaemonRunning } = await import('./daemon');
  const { sendCommand } = await import('./daemon-client');
  const id = 'ios_test';
  saveState(id, { instanceId: id, instanceType: 'ios', apiUrl: 'http://127.0.0.1:1', token: 'token' });
  process.env['LIM_DAEMON_INSTANCE_ID'] = id;
  jest.spyOn(console, 'error').mockImplementation(() => {});
  const exit = jest.spyOn(process, 'exit').mockImplementation((() => {}) as never);
  const newClient = () => {
    const client = {
      state: 'connected',
      getConnectionState: () => client.state,
      tap: jest.fn(),
      disconnect: jest.fn(),
    };
    createInstanceClient.mockResolvedValueOnce(client);
    return client;
  };
  const [first, second] = [newClient(), newClient()];

  startDaemonServer();
  while (!isDaemonRunning(id)) await new Promise((resolve) => setTimeout(resolve, 5));
  await sendCommand(id, 'tap', [1, 2]);
  first.state = 'reconnecting';
  await sendCommand(id, 'tap', [1, 2]);
  expect(first.tap).toHaveBeenCalledTimes(2);
  first.state = 'disconnected';
  await Promise.all([sendCommand(id, 'tap', [1, 2]), sendCommand(id, 'tap', [3, 4])]);
  expect(first.tap).toHaveBeenCalledTimes(2);
  expect(second.tap).toHaveBeenCalledTimes(2);

  process.emit('SIGTERM');
  expect(exit).toHaveBeenCalledWith(0);
});
