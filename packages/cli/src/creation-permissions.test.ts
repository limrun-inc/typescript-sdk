import { BaseCommand } from './base-command';
import IosCreate from './commands/ios/create';
import AndroidCreate from './commands/android/create';
import XcodeCreate from './commands/xcode/create';
import GradleCreate from './commands/gradle/create';
import Run from './commands/run';
import XcodeSync from './commands/xcode/sync';
import XcodeTest from './commands/xcode/test';
import GradleSync from './commands/gradle/sync';

jest.mock('./lib/config', () => ({
  ...jest.requireActual('./lib/config'),
  registerCreatedInstance: jest.fn(),
}));

const platforms = [
  [IosCreate, 'iosInstances'],
  [AndroidCreate, 'androidInstances'],
  [XcodeCreate, 'xcodeInstances'],
  [GradleCreate, 'gradleInstances'],
] as const;

describe.each(platforms)('%s create permissions', (Command, resource) => {
  test.each([
    { permissions: [], reuse: false },
    { permissions: [], reuse: true },
    { permissions: ['asset:name/fixtures/*:read'], reuse: false },
    { permissions: ['asset:name/fixtures/*:read'], reuse: true },
    { permissions: [], reuse: false, identity: true },
    { permissions: ['asset:name/fixtures/*:read'], reuse: false, identity: true },
  ])('sends explicit grants %j', async ({ permissions, reuse, identity = false }) => {
    const stop = new Error('stop after capturing create');
    const create = jest.fn().mockRejectedValue(stop);
    const command = new Command([], {} as never);
    Object.assign(command, {
      parse: async () => ({
        args: {},
        flags: {
          'reuse-if-exists': reuse,
          ...(resource === 'xcodeInstances' && { 'no-snapshot': true }),
          ...(permissions.length && { permission: permissions }),
          ...(identity && { 'enable-identity-token': true }),
        },
      }),
      withAuth: async (fn: () => Promise<void>) => fn(),
      info: jest.fn(),
    });
    // A caller without iOS permissions, so the sandbox gets no default iOS folder.
    const get = jest.fn().mockResolvedValue({ type: 'organization', permissions: [] });
    Object.defineProperty(command, 'client', { value: { [resource]: { create }, get } });
    await expect(command.run()).rejects.toThrow(stop);
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        reuseIfExists: reuse ? true : undefined,
        spec: expect.objectContaining({
          role: { permissions: identity ? [...permissions, 'idtoken:*:create'] : permissions },
        }),
      }),
    );
  });
});

test.each([Run, XcodeSync, XcodeTest, GradleSync])('%s exposes creation-time permissions', (Command) => {
  expect(Command.flags.permission).toBe(BaseCommand.permissionFlags.permission);
  expect(Command.flags['enable-identity-token']).toBe(BaseCommand.permissionFlags['enable-identity-token']);
});

test.each([
  [IosCreate, 'iosInstances', 'xcodeInstances', 'xcode'],
  [XcodeCreate, 'xcodeInstances', 'iosInstances', 'ios'],
] as const)(
  '%s preserves label reuse for paired creations with requested permissions',
  async (Command, primary, secondary, flag) => {
    const permissions = ['asset:name/fixtures/*:read'];
    const stop = new Error('stop after capturing paired create');
    const primaryCreate = jest.fn().mockResolvedValue({
      metadata: { id: 'instance_test' },
      status: { state: 'ready' },
    });
    const secondaryCreate = jest.fn().mockRejectedValue(stop);
    const command = new Command([], {} as never);
    Object.assign(command, {
      parse: async () => ({
        args: {},
        flags: {
          [flag]: true,
          'reuse-if-exists': true,
          'no-snapshot': true,
          permission: permissions,
        },
      }),
      withAuth: async (fn: () => Promise<void>) => fn(),
      consoleStreamUrl: () => 'https://console.example.test/stream/instance_test',
      info: jest.fn(),
    });
    Object.defineProperty(command, 'client', {
      value: {
        [primary]: { create: primaryCreate, createClient: jest.fn().mockResolvedValue({}) },
        [secondary]: { create: secondaryCreate },
        get: jest.fn().mockResolvedValue({ type: 'organization', permissions: [] }),
      },
    });
    await expect(command.run()).rejects.toThrow(stop);
    expect(primaryCreate).toHaveBeenCalledWith(expect.objectContaining({ reuseIfExists: true }));
    expect(secondaryCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        reuseIfExists: true,
        spec: expect.objectContaining({ role: { permissions: flag === 'xcode' ? permissions : [] } }),
      }),
    );
  },
);

describe('xcode create default iOS folder', () => {
  const run = async (whoami: object, flags: Record<string, unknown> = {}) => {
    const stop = new Error('stop after capturing create');
    const create = jest.fn().mockRejectedValue(stop);
    const info = jest.fn();
    const command = new XcodeCreate([], {} as never);
    Object.assign(command, {
      parse: async () => ({ args: {}, flags: { 'no-snapshot': true, ...flags } }),
      withAuth: async (fn: () => Promise<void>) => fn(),
      info,
    });
    const get = jest.fn().mockResolvedValue(whoami);
    Object.defineProperty(command, 'client', { value: { xcodeInstances: { create }, get } });
    await expect(command.run()).rejects.toThrow(stop);
    return { params: create.mock.calls[0][0], info, get };
  };

  test('names the sandbox in the folder it grants', async () => {
    const { params } = await run({ type: 'organization', permissions: ['*:*:all'] });
    expect(params.spec.role.permissions).toEqual([
      expect.stringMatching(/^ios:name\/shared\/xcode-[0-9a-f]{8}\/\*:all$/),
    ]);
    expect(`ios:name/${params.metadata.name}/*:all`).toBe(params.spec.role.permissions[0]);
  });

  test('grants the folder but leaves a sandbox meant for reuse unnamed', async () => {
    const { params } = await run(
      { type: 'organization', permissions: ['*:*:all'] },
      { 'reuse-if-exists': true, label: ['ci=1'] },
    );
    expect(params.spec.role.permissions).toEqual([expect.stringMatching(/^ios:name\/shared\/xcode-/)]);
    expect(params.metadata.name).toBeUndefined();
  });

  test('keeps an explicit iOS permission and asks nothing', async () => {
    const { params, get } = await run({}, { permission: ['ios:name/ci/*:all'] });
    expect(params.spec.role.permissions).toEqual(['ios:name/ci/*:all']);
    expect(params.metadata).toBeUndefined();
    expect(get).not.toHaveBeenCalled();
  });

  test('creates the sandbox without a folder when whoami fails', async () => {
    const stop = new Error('stop after capturing create');
    const create = jest.fn().mockRejectedValue(stop);
    const command = new XcodeCreate([], {} as never);
    Object.assign(command, {
      parse: async () => ({ args: {}, flags: { 'no-snapshot': true } }),
      withAuth: async (fn: () => Promise<void>) => fn(),
      info: jest.fn(),
    });
    const get = jest.fn().mockRejectedValue(new Error('offline'));
    Object.defineProperty(command, 'client', { value: { xcodeInstances: { create }, get } });
    await expect(command.run()).rejects.toThrow(stop);
    expect(create.mock.calls[0][0].spec.role.permissions).toEqual([]);
  });

  test('says which permission to pass when there is no default', async () => {
    const { params, info } = await run({ type: 'organization', permissions: ['xcode:*:all'] });
    expect(params.spec.role.permissions).toEqual([]);
    expect(info).toHaveBeenCalledWith(expect.stringContaining("--permission 'ios:name/<folder>/*:all'"));
  });
});
