import { NotFoundError, XcodeSelectionUnsupportedError } from '@limrun/api';
import { BaseCommand } from './base-command';
import { clearLastInstanceId, LastXcodeInstance } from './lib/config';
import { stopDaemon } from './lib/daemon';

jest.mock('./lib/config', () => ({
  ...jest.requireActual('./lib/config'),
  clearLastInstanceId: jest.fn(),
}));
jest.mock('./lib/daemon', () => ({
  ...jest.requireActual('./lib/daemon'),
  stopDaemon: jest.fn(),
}));

const clearLastInstanceIdMock = clearLastInstanceId as jest.MockedFunction<typeof clearLastInstanceId>;
const stopDaemonMock = stopDaemon as jest.MockedFunction<typeof stopDaemon>;

class TestCommand extends BaseCommand {
  infoLines: string[] = [];
  probe = jest.fn<Promise<unknown>, [string]>();

  async run(): Promise<void> {}

  protected override info(message = ''): void {
    this.infoLines.push(message);
  }

  protected override get client(): BaseCommand['client'] {
    return { xcodeInstances: { get: this.probe } } as unknown as BaseCommand['client'];
  }

  markCreated(id: string): void {
    this._instancesCreatedThisRun.add(id);
  }

  read<T>(target: LastXcodeInstance, source: 'explicit' | 'env' | 'memory', call: () => Promise<T>) {
    (this as unknown as { _lastResolvedXcodeSource: string })._lastResolvedXcodeSource = source;
    return this.readXcodeSelectionOrForget(target, call);
  }

  refusal(err: unknown) {
    return this.xcodeRefusal(err);
  }

  apply(setXcode: () => Promise<unknown>, requested: { version: string; source: 'flag' | 'workspace' }) {
    const client = { setXcode } as unknown as Parameters<BaseCommand['applyXcodeVersionToClient']>[1];
    return this.applyXcodeVersionToClient(target, client, requested);
  }
}

const target: LastXcodeInstance = { id: 'sandbox_euna_gone', type: 'xcode' };
const unsupported = () => new XcodeSelectionUnsupportedError('GET /xcode');
const notFound = () => new NotFoundError(404, { message: 'not found' }, undefined, new Headers());
const daemonError = (status: number, body: string): Error =>
  Object.assign(new Error(`HTTP ${status}`), { status, body });

describe('readXcodeSelectionOrForget', () => {
  beforeEach(() => {
    clearLastInstanceIdMock.mockReset();
    stopDaemonMock.mockReset();
    delete process.env.LIM_XCODE_INSTANCE_URL;
    delete process.env.LIM_XCODE_INSTANCE_TOKEN;
  });

  it('forgets a remembered sandbox the API no longer knows instead of calling its daemon old', async () => {
    // The remembered sandbox was deleted (idle timeout, another machine). Its cached URL yields a
    // 404 that the SDK phrases as "daemon predates selection"; the API says gone.
    const cmd = new TestCommand([], {} as never);
    cmd.probe.mockRejectedValue(notFound());
    await expect(cmd.read(target, 'memory', () => Promise.reject(unsupported()))).resolves.toBeUndefined();
    expect(cmd.probe).toHaveBeenCalledWith(target.id, undefined);
    expect(stopDaemonMock).toHaveBeenCalledWith(target.id);
    expect(clearLastInstanceIdMock).toHaveBeenCalledWith(target.id);
    expect(cmd.infoLines.join('\n')).toContain('no longer exists');
  });

  it('reports a vanished sandbox named explicitly as not found, not as "no sandbox"', async () => {
    const cmd = new TestCommand([], {} as never);
    cmd.probe.mockRejectedValue(notFound());
    await expect(cmd.read(target, 'explicit', () => Promise.reject(unsupported()))).rejects.toBeInstanceOf(
      NotFoundError,
    );
    expect(clearLastInstanceIdMock).not.toHaveBeenCalled();
  });

  it('forgets a remembered sandbox whose record says it terminated', async () => {
    // Get still serves a deleted sandbox's record, with its final state.
    const cmd = new TestCommand([], {} as never);
    cmd.probe.mockResolvedValue({ metadata: { id: target.id }, status: { state: 'terminated' } });
    await expect(cmd.read(target, 'memory', () => Promise.reject(unsupported()))).resolves.toBeUndefined();
    expect(clearLastInstanceIdMock).toHaveBeenCalledWith(target.id);
  });

  it('takes a set-instance sandbox at its word, since the API has no record of it', async () => {
    const cmd = new TestCommand([], {} as never);
    const local: LastXcodeInstance = { id: 'xcode_local_0123456789ab', type: 'xcode' };
    await expect(cmd.read(local, 'memory', () => Promise.reject(unsupported()))).rejects.toBeInstanceOf(
      XcodeSelectionUnsupportedError,
    );
    expect(cmd.probe).not.toHaveBeenCalled();
  });

  it('keeps the unsupported error when the sandbox is alive', async () => {
    const cmd = new TestCommand([], {} as never);
    cmd.probe.mockResolvedValue({ metadata: { id: target.id }, status: { state: 'ready' } });
    await expect(cmd.read(target, 'memory', () => Promise.reject(unsupported()))).rejects.toBeInstanceOf(
      XcodeSelectionUnsupportedError,
    );
    expect(clearLastInstanceIdMock).not.toHaveBeenCalled();
  });

  it('takes a sandbox this run created, or an env-pinned one, at its word', async () => {
    const cmd = new TestCommand([], {} as never);
    cmd.markCreated(target.id);
    await expect(cmd.read(target, 'memory', () => Promise.reject(unsupported()))).rejects.toBeInstanceOf(
      XcodeSelectionUnsupportedError,
    );
    process.env.LIM_XCODE_INSTANCE_URL = 'https://euna.limrun.net/v1/sandbox_euna_pinned/xcode';
    process.env.LIM_XCODE_INSTANCE_TOKEN = 'opaque-token';
    const pinned = new TestCommand([], {} as never);
    const envTarget = (await import('./lib/set-instance')).envInstanceTarget('xcode')!;
    await expect(pinned.read(envTarget, 'env', () => Promise.reject(unsupported()))).rejects.toBeInstanceOf(
      XcodeSelectionUnsupportedError,
    );
    expect(cmd.probe).not.toHaveBeenCalled();
    expect(pinned.probe).not.toHaveBeenCalled();
  });

  it('passes other failures and successes through untouched', async () => {
    const cmd = new TestCommand([], {} as never);
    await expect(cmd.read(target, 'memory', () => Promise.resolve('ok'))).resolves.toBe('ok');
    await expect(cmd.read(target, 'memory', () => Promise.reject(new Error('boom')))).rejects.toThrow('boom');
    expect(cmd.probe).not.toHaveBeenCalled();
  });
});

describe('applyXcodeVersionToClient', () => {
  const retired = 'Xcode 27.1 is not available on this sandbox; available: 26.4, 27.2';
  const refusedWith = (status: number) => () =>
    Promise.reject(daemonError(status, JSON.stringify({ message: retired })));

  it('names the local fix when a saved minor is no longer installed', async () => {
    const cmd = new TestCommand([], {} as never);
    await expect(cmd.apply(refusedWith(400), { version: '27.1', source: 'workspace' })).rejects.toThrow(
      `${retired}. This workspace prefers Xcode 27.1; pick an installed version with \`lim xcode version set <version>\``,
    );
  });
  it('gives a flag the daemon words alone', async () => {
    const cmd = new TestCommand([], {} as never);
    await expect(cmd.apply(refusedWith(400), { version: '27.1', source: 'flag' })).rejects.toThrow(retired);
    await expect(cmd.apply(refusedWith(400), { version: '27.1', source: 'flag' })).rejects.not.toThrow(
      'prefers',
    );
  });
  it('a busy sandbox is reported as such for a saved preference too', async () => {
    const cmd = new TestCommand([], {} as never);
    await expect(cmd.apply(refusedWith(409), { version: '27.1', source: 'workspace' })).rejects.toThrow(
      retired,
    );
    await expect(cmd.apply(refusedWith(409), { version: '27.1', source: 'workspace' })).rejects.not.toThrow(
      'prefers',
    );
  });
  it('an already bound sandbox needs no switch', async () => {
    const cmd = new TestCommand([], {} as never);
    await cmd.apply(() => Promise.resolve({ alreadyBound: true }), { version: '27', source: 'workspace' });
    expect(cmd.infoLines).toEqual([]);
  });
});

describe('xcodeRefusal', () => {
  it('returns the daemon message for 400 and 409, nothing for other failures', () => {
    const cmd = new TestCommand([], {} as never);
    const notAvailable = 'Xcode 25 is not available on this sandbox; available: 26, 27';
    expect(cmd.refusal(daemonError(400, JSON.stringify({ message: notAvailable })))).toEqual({
      status: 400,
      message: notAvailable,
    });
    expect(cmd.refusal(daemonError(409, 'busy'))).toEqual({ status: 409, message: 'busy' });
    expect(cmd.refusal(daemonError(500, 'boom'))).toBeUndefined();
    expect(cmd.refusal(new Error('network'))).toBeUndefined();
  });
});
