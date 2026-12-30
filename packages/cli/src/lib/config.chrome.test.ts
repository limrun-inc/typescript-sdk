import fs from 'fs';
import os from 'os';
import path from 'path';

const CHROME_TID = 'chrome_usea_01m02anjqredzr42pcn8s8jx90';
const XCODE_TID = 'xcode_usea_01m02anjqredzr42pcn8s8jx91';

function instance(id: string) {
  return {
    metadata: { id, organizationId: 'org_01abc', createdAt: '2026-12-15T00:00:00Z' },
    spec: { region: 'us-example1', inactivityTimeout: '3m' },
    status: {
      state: 'ready' as const,
      apiUrl: `https://node.example/v1/${id}`,
      endpointWebSocketUrl: `wss://node.example/v1/${id}/endpointWebSocket`,
      token: `${id}-token`,
    },
  };
}

describe('Chrome last-instance memory', () => {
  let home: string;
  let config: typeof import('./config');

  beforeEach(() => {
    home = fs.mkdtempSync(path.join(os.tmpdir(), 'lim-chrome-'));
    jest.spyOn(os, 'homedir').mockReturnValue(home);
    jest.isolateModules(() => {
      config = require('./config');
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
    fs.rmSync(home, { recursive: true, force: true });
  });

  it('remembers a created Chrome instance in its own slot and forgets it on delete', () => {
    config.registerCreatedInstance(instance(XCODE_TID) as never);
    const record = config.registerCreatedInstance(instance(CHROME_TID) as never);
    expect(record).toMatchObject({ id: CHROME_TID, type: 'chrome', token: `${CHROME_TID}-token` });
    expect(config.loadLastChromeInstance()).toMatchObject({ id: CHROME_TID, type: 'chrome' });
    // A Chrome instance must not take the place of the Xcode sandbox that builds target.
    expect(config.loadLastXcodeInstance()).toMatchObject({ id: XCODE_TID, type: 'xcode' });

    config.clearLastInstanceId(CHROME_TID);
    expect(config.loadLastChromeInstance()).toBeNull();
    expect(config.loadLastXcodeInstance()).toMatchObject({ id: XCODE_TID });
  });

  it('fills in credentials fetched later for the remembered Chrome instance', () => {
    config.setLastInstance({ id: CHROME_TID, type: 'chrome' });
    config.saveInstanceCache(CHROME_TID, { apiUrl: 'https://node.example/api', token: 'control-token' });
    expect(config.loadLastChromeInstance()).toEqual({
      id: CHROME_TID,
      type: 'chrome',
      apiUrl: 'https://node.example/api',
      token: 'control-token',
    });
  });
});
