import fs from 'fs';
import os from 'os';
import path from 'path';
import type { DestinationTunnelInspectionEvent } from '@limrun/api';
import {
  runTunnelForeground,
  runTunnelStatus,
  serveTunnelDetached,
  tunnelClientFacade,
  type TunnelClientFacade,
  type TunnelCommandIO,
} from './tunnel-command';
import { InstanceConnectionLostError } from './instance-connection-lost';
import { loadTunnelProcess, updateTunnelProcess, type TunnelProcessState } from './tunnel-process';

jest.mock('./tunnel-process', () => ({
  ...jest.requireActual('./tunnel-process'),
  loadTunnelProcess: jest.fn(),
  updateTunnelProcess: jest.fn(),
  clearTunnelProcess: jest.fn(),
  isTunnelProcessCancelled: () => false,
  capTunnelLog: jest.fn(),
}));

describe('tunnel client facade inspection wiring', () => {
  const io: TunnelCommandIO = {
    error: (message): never => {
      throw new Error(message);
    },
    output: () => {},
    info: () => {},
    outputJson: () => {},
    isJsonEnabled: () => false,
  };

  test('propagates negotiated inspection settings and callbacks', async () => {
    const startTunnel = jest.fn(async () => ({
      tunnelId: 'tunnel-1',
      close: () => {},
      getConnectionState: () => 'connected' as const,
      onConnectionStateChange: () => () => {},
    }));
    const facade = tunnelClientFacade(
      {
        startTunnel,
        getTunnelStatus: async () => ({}),
        stopTunnel: async () => {},
      },
      () => {},
      'info',
    );
    const onInspectionEvent = (_event: DestinationTunnelInspectionEvent): void => {};
    const onInspectionError = (): void => {};
    await facade.startTunnel({
      selectors: ['api.example.test'],
      inspection: {
        enabled: true,
        captureBodies: true,
        maxBodyBytes: 1024,
        persist: true,
        ttlSeconds: 3600,
      },
      onInspectionEvent,
      onInspectionError,
      resetsInactivityTimeout: true,
    });

    expect(startTunnel).toHaveBeenCalledWith({
      selectors: ['api.example.test'],
      logLevel: 'info',
      inspection: {
        enabled: true,
        captureBodies: true,
        maxBodyBytes: 1024,
        persist: true,
        ttlSeconds: 3600,
      },
      onInspectionEvent,
      onInspectionError,
      resetsInactivityTimeout: true,
    });
  });

  test('starts the foreground tunnel with the context resetsInactivityTimeout', async () => {
    const startTunnel = jest.fn(async () => {
      throw new Error('stop after start');
    });
    await expect(
      runTunnelForeground({
        product: 'ios',
        instanceId: 'instance-1',
        selectors: ['localhost:8081'],
        reconnect: false,
        inspect: false,
        harBodyLimit: 1024,
        resetsInactivityTimeout: true,
        connect: async () => ({
          startTunnel,
          getTunnelStatus: async () => ({}),
          stopTunnel: async () => {},
          disconnect: () => {},
        }),
        io,
      }),
    ).rejects.toThrow();
    expect(startTunnel).toHaveBeenCalledWith(expect.objectContaining({ resetsInactivityTimeout: true }));
  });

  test('disconnects the client when HAR setup fails', async () => {
    const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'lim-tunnel-command-'));
    const occupiedPath = path.join(temporary, 'file');
    fs.writeFileSync(occupiedPath, 'not a directory');
    const disconnect = jest.fn();
    const client: TunnelClientFacade = {
      startTunnel: jest.fn(async () => {
        throw new Error('must not start');
      }),
      getTunnelStatus: async () => ({}),
      stopTunnel: async () => {},
      disconnect,
    };

    try {
      await expect(
        runTunnelForeground({
          product: 'android',
          instanceId: 'instance-1',
          selectors: ['api.example.test'],
          reconnect: true,
          inspect: true,
          harBodyLimit: 1024,
          harPath: path.join(occupiedPath, 'capture.har'),
          resetsInactivityTimeout: false,
          connect: async () => client,
          io,
        }),
      ).rejects.toThrow();
      expect(disconnect).toHaveBeenCalledTimes(1);
      expect(client.startTunnel).not.toHaveBeenCalled();
    } finally {
      fs.rmSync(temporary, { recursive: true, force: true });
    }
  });

  test('a detached tunnel that lost its instance fails, so that its log says why', async () => {
    jest.mocked(loadTunnelProcess).mockReturnValue({
      pid: process.pid,
      logPath: '/dev/null',
    } as TunnelProcessState);
    const serving = serveTunnelDetached(
      {
        product: 'ios',
        instanceId: 'instance-1',
        selectors: ['localhost:8081'],
        reconnect: false,
        inspect: false,
        harBodyLimit: 0,
        resetsInactivityTimeout: false,
        connect: async () => ({
          startTunnel: async () => ({
            tunnelId: 'tunnel-1',
            close: () => {},
            getConnectionState: () => 'disconnected' as const,
            onConnectionStateChange: () => () => {},
          }),
          getTunnelStatus: async () => ({}),
          stopTunnel: async () => {},
          disconnect: () => {},
        }),
        io,
      },
      'owner-1',
    );
    await expect(serving).rejects.toBeInstanceOf(InstanceConnectionLostError);
    expect(updateTunnelProcess).toHaveBeenCalled();
  });
});

describe('tunnel status', () => {
  const failure = { tunnelId: 'tunnel-old', connectionId: 1, selectorId: 'selector-1', reason: 'refused' };
  const active = {
    tunnelId: 'tunnel-new',
    state: 'ready',
    selectors: [],
    inspection: { enabled: false, captureBodies: false, persist: false },
  };
  async function status(result: object) {
    const lines: string[] = [];
    const isActive = await runTunnelStatus({
      instanceId: 'instance-1',
      connect: async () => ({
        getTunnelStatus: async () => result as never,
        stopTunnel: async () => {},
        disconnect: () => {},
      }),
      io: {
        error: (message): never => {
          throw new Error(message);
        },
        info: () => {},
        output: (line) => void lines.push(line),
        outputJson: () => {},
        isJsonEnabled: () => false,
      },
      renderActive: () => {},
    });
    return { isActive, text: lines.join('\n') };
  }

  test('reports no active tunnel, with the dial failure of the last one', async () => {
    const { isActive, text } = await status({ lastDialFailure: failure });
    expect(isActive).toBe(false);
    expect(text).toContain('Last dial failure: tunnel tunnel-old');
  });

  test('leaves out a dial failure of an earlier tunnel while another is active', async () => {
    const { isActive, text } = await status({ active, lastDialFailure: failure });
    expect(isActive).toBe(true);
    expect(text).not.toContain('Last dial failure');
  });
});
