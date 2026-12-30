import fs from 'fs';
import os from 'os';
import path from 'path';

const WINDOWS_TID = 'windows_usea_01m02anjqredzr42pcn8s8jx90';
const MACOS_TID = 'macos_usea_01m02anjqredzr42pcn8s8jx91';

function instance(id: string) {
  return {
    metadata: { id, organizationId: 'org_01abc', createdAt: '2026-12-06T00:00:00Z' },
    spec: { region: 'us-example1', inactivityTimeout: '3m' },
    status: {
      state: 'ready' as const,
      apiUrl: `https://node.example/v1/${id}/api`,
      endpointWebSocketUrl: `wss://node.example/v1/${id}/endpointWebSocket`,
      token: `${id}-token`,
    },
  };
}

describe('Windows last-instance memory', () => {
  let home: string;
  let config: typeof import('./config');

  beforeEach(() => {
    home = fs.mkdtempSync(path.join(os.tmpdir(), 'lim-windows-'));
    jest.spyOn(os, 'homedir').mockReturnValue(home);
    jest.isolateModules(() => {
      config = require('./config');
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
    fs.rmSync(home, { recursive: true, force: true });
  });

  it('remembers a created Windows instance in its own slot and forgets it on delete', () => {
    config.registerCreatedInstance(instance(MACOS_TID) as never);
    const record = config.registerCreatedInstance(instance(WINDOWS_TID) as never);
    expect(record).toMatchObject({ id: WINDOWS_TID, type: 'windows', token: `${WINDOWS_TID}-token` });
    expect(config.loadLastWindowsInstance()).toMatchObject({ id: WINDOWS_TID, type: 'windows' });
    expect(config.loadLastMacosInstance()).toMatchObject({ id: MACOS_TID, type: 'macos' });
    expect(config.loadLastXcodeInstance()).toBeNull();

    config.clearLastInstanceId(WINDOWS_TID);
    expect(config.loadLastWindowsInstance()).toBeNull();
    expect(config.loadLastMacosInstance()).toMatchObject({ id: MACOS_TID });
  });
});
