import { Args, Flags } from '@oclif/core';
import type { MacosPermission, MacosPermissionResult } from '@limrun/api';
import { BaseCommand } from '../base-command';

/** The CLI's kebab-case permission names and the names the instance takes. */
export const MACOS_PERMISSIONS: Record<string, MacosPermission> = {
  accessibility: 'accessibility',
  'screen-recording': 'screenRecording',
  'input-monitoring': 'inputMonitoring',
  'post-events': 'postEvents',
  'full-disk-access': 'fullDiskAccess',
  'developer-tools': 'developerTools',
  'remote-desktop': 'remoteDesktop',
};

const kebabNames = Object.fromEntries(
  Object.entries(MACOS_PERMISSIONS).map(([kebab, wire]) => [wire, kebab]),
);

/** The permissions a running app only sees after a restart, which the instance gives it. */
const RELAUNCHING_PERMISSIONS = new Set<MacosPermission>([
  'screenRecording',
  'inputMonitoring',
  'postEvents',
  'fullDiskAccess',
]);

/** Turns the CLI's permission names, or `all`, into the instance's names, without repeats. */
export function parseMacosPermissions(names: string[]): MacosPermission[] {
  const permissions = new Set<MacosPermission>();
  for (const name of names) {
    if (name === 'all') {
      Object.values(MACOS_PERMISSIONS).forEach((p) => permissions.add(p));
      continue;
    }
    const permission = MACOS_PERMISSIONS[name];
    if (!permission) {
      throw new Error(
        `Unknown permission ${name}. Use one or more of: ${Object.keys(MACOS_PERMISSIONS).join(
          ', ',
        )}, or all.`,
      );
    }
    permissions.add(permission);
  }
  return [...permissions];
}

export function macosPermissionCommand(allowed: boolean): typeof BaseCommand {
  const verb = allowed ? 'grant' : 'revoke';
  return class MacosPermissionCommand extends BaseCommand {
    static summary =
      allowed ?
        'Grant privacy permissions to an app on a macOS instance'
      : 'Revoke privacy permissions from an app on a macOS instance';
    static description =
      (allowed ?
        'Allow an app the privacy permissions System Settings lists under Privacy & Security, as if you switched them on there. '
      : 'Deny an app privacy permissions, as if you switched them off in System Settings. ') +
      'Name the app by its bundle ID, its name, the path of its .app bundle, or the absolute path of an executable. ' +
      'All the permissions change together. ' +
      'Changing any of these quits and reopens the app if it is running, so set them before you start a test in it: ' +
      `${[...RELAUNCHING_PERMISSIONS].map((permission) => kebabNames[permission]).join(', ')}. ` +
      'Camera, microphone and other permissions macOS keeps per user are not covered: answer their prompts on the screen.';
    static examples =
      allowed ?
        [
          '<%= config.bin %> macos grant com.example.App accessibility screen-recording',
          '<%= config.bin %> macos grant Terminal full-disk-access',
          '<%= config.bin %> macos grant /usr/local/bin/agent all --id <instance-ID> --json',
        ]
      : [
          '<%= config.bin %> macos revoke com.example.App screen-recording',
          '<%= config.bin %> macos revoke Terminal all --json',
        ];
    // Without strict, oclif would show APP as variadic too.
    static usage = `macos ${verb} APP PERMISSION... [--id <value>] [--json]`;
    static strict = false;

    static args = {
      app: Args.string({
        description: 'Bundle ID, app name, .app bundle path, or absolute path of an executable',
        required: true,
      }),
      permission: Args.string({
        description: `One or more permissions to ${verb}, or all`,
        required: true,
        options: [...Object.keys(MACOS_PERMISSIONS), 'all'],
      }),
    };

    static flags = {
      ...BaseCommand.baseFlags,
      id: Flags.string({ description: 'macOS instance ID. Defaults to the last created macOS instance.' }),
    };

    async run(): Promise<void> {
      const { args, argv, flags } = await this.parse(MacosPermissionCommand);
      this.setParsedFlags(flags);
      let permissions: MacosPermission[];
      try {
        permissions = parseMacosPermissions((argv as string[]).slice(1));
      } catch (error) {
        this.error((error as Error).message);
      }
      await this.withAuth(async () => {
        const { client } = await this.resolveMacosClient(flags.id);
        const relaunching = permissions.filter((permission) => RELAUNCHING_PERMISSIONS.has(permission));
        if (relaunching.length > 0) {
          this.warn(
            `Changing ${relaunching.map((p) => kebabNames[p]).join(', ')} quits and reopens ${
              args.app
            } if it is running, which interrupts a test in it.`,
          );
        }
        const results = await client.setPermissions(
          permissions.map((permission) => ({ permission, app: args.app, allowed })),
        );
        this.outputResult(results, results.map(describe).join('\n'));
      });
    }
  };
}

function describe(result: MacosPermissionResult): string {
  const name = kebabNames[result.permission] ?? result.permission;
  const app = result.client && result.client !== result.app ? `${result.app} (${result.client})` : result.app;
  return result.allowed ? `granted ${name} to ${app}` : `revoked ${name} from ${app}`;
}
