import { secretEnvFlags } from '../../lib/secret-env-flags';
import { parseSecretEnv } from '../../lib/secret-env';
import { Flags } from '@oclif/core';
import { BaseCommand } from '../../base-command';
import { getIosInstanceClient, setSessionAutoStart } from '../../lib/instance-client-factory';
import { readStdin } from '../../lib/stdin';
import { clearLastInstanceId, registerCreatedInstance } from '../../lib/config';
import { stopDaemon } from '../../lib/daemon';
import {
  SimctlCompat,
  type GivenDevice,
  loadDeviceDetails,
  loadGivenDevices,
  removeDeviceDetails,
  simctlOwner,
  writeDeviceDetails,
} from '../../lib/simctl-compat-runner';

type SimctlResult = {
  code: number;
  stdout: string;
  stderr: string;
};

export default class IosSimctl extends BaseCommand {
  static summary = 'Run simctl on a running iOS instance';
  static description =
    'Run `simctl` against the target iOS instance with streaming stdout/stderr. Pass the command arguments after the subcommand, for example `lim ios simctl -- listapps booted`.\n\n' +
    'With --compat the command acts as a local `xcrun simctl` for tools that drive simctl themselves. Its devices are the Limrun iOS instances its `create` made, which carry the label simctl-owner=<owner>, so `list` and `delete all` never reach your other instances. LIM_SIMCTL_OWNER names the owner; it defaults to an ID made once for this machine. Instances listed with their credentials in the file LIM_SIMCTL_DEVICES_FILE names, such as the simulator an Xcode sandbox is attached to, are devices too. ' +
    'Each device has a UDID derived from its instance ID. `list`, `create`, `delete`, `boot`, `shutdown`, `bootstatus`, `install`, `io <device> screenshot` and `keychain <device> add-root-cert` are handled by Limrun; ' +
    '`launch`, `terminate`, `openurl`, `privacy`, `push`, `location`, `status_bar`, `ui`, `listapps`, `appinfo`, `getenv`, `pbcopy`, `pbpaste`, `addmedia` and `uninstall` run on the device. ' +
    'Other subcommands exit with status 2.';
  static examples = [
    '<%= config.bin %> ios simctl --compat -- list devices --json',
    '<%= config.bin %> ios simctl --compat -- create "CI iPhone" com.apple.CoreSimulator.SimDeviceType.iPhone-16-Pro com.apple.CoreSimulator.SimRuntime.iOS-26-0',
    '<%= config.bin %> ios simctl --compat -- launch <UDID> com.example.app',
    '<%= config.bin %> ios simctl -- listapps booted',
    '<%= config.bin %> ios simctl -- getenv booted HOME',
    '<%= config.bin %> ios simctl -- listapps booted --json',
    'echo hello | <%= config.bin %> ios simctl -- pbcopy booted',
    '<%= config.bin %> ios simctl -- pbpaste booted',
  ];

  static strict = false;

  static args = {};

  static flags = {
    ...BaseCommand.baseFlags,
    ...secretEnvFlags,
    id: Flags.string({
      description: 'iOS instance ID to target. Defaults to the last created iOS instance.',
    }),
    compat: Flags.boolean({
      description:
        'Act as a local `xcrun simctl` whose devices are the iOS instances it created on this machine. Output and exit statuses follow simctl; cannot be combined with --id, --json or --env-from-secret.',
      default: false,
    }),
  };

  async run(): Promise<void> {
    const parsed = await this.parse(IosSimctl as any);
    const flags = parsed.flags as Record<string, any>;
    const rawArgs = (parsed.argv as string[]) ?? [];
    this.setParsedFlags(flags);

    if (flags.compat) {
      await this.runCompat(flags, rawArgs);
      return;
    }

    // pbcopy is the only allowed subcommand that reads standard input. Read it once, outside
    // withAuth: a retry against a replacement instance would find stdin drained.
    const stdin = rawArgs[0] === 'pbcopy' ? await readStdin() : undefined;

    await this.withAuth(async () => {
      if (rawArgs.length === 0) {
        this.error('Provide at least one simctl argument after `lim ios simctl --`.');
      }

      const resolvedInstance = this.resolveIosInstance(flags.id);
      const id = resolvedInstance.id;
      const envFromSecret = parseSecretEnv(flags['env-from-secret']);
      await this.ensureSecretPermissions(id, envFromSecret);
      if (false) {
        this.error('ios simctl only supports iOS instances');
      }

      const { client, disconnect } = await getIosInstanceClient(this.client, resolvedInstance);

      try {
        const execution = client.simctl(rawArgs, {
          envFromSecret,
          ...(stdin === undefined ? {} : { stdin }),
        });

        if (flags.json) {
          const result = (await execution.wait()) as SimctlResult;
          this.outputJson(result);
          if (result.code !== 0) this.exit(result.code);
          return;
        }

        execution.on('stdout', (chunk: Buffer) => {
          process.stdout.write(chunk);
        });
        execution.on('stderr', (chunk: Buffer) => {
          process.stderr.write(chunk);
        });

        const result = (await new Promise<SimctlResult>((resolve, reject) => {
          execution.once('exit', (code: number) => {
            execution
              .wait()
              .then((waitResult: SimctlResult) => resolve({ ...waitResult, code }))
              .catch(reject);
          });
          execution.once('error', reject);
        })) as SimctlResult;

        if (result.code !== 0) {
          this.error(`simctl failed with exit code ${result.code}`, { exit: result.code });
        }
      } finally {
        disconnect();
      }
    });
  }

  private async runCompat(flags: Record<string, any>, rawArgs: string[]): Promise<void> {
    if (flags.id || flags.json || flags['env-from-secret']?.length) {
      this.error('--compat cannot be combined with --id, --json or --env-from-secret.');
    }
    // Standard output carries only what simctl would print, so connections stay quiet.
    setSessionAutoStart({ enabled: false, silent: true });
    // Built per attempt: a retry after login must use the client holding the new credentials.
    const compat = () =>
      new SimctlCompat(
        this.client,
        {
          stdout: (chunk) => process.stdout.write(chunk),
          stderr: (chunk) => process.stderr.write(chunk),
          readStdin,
        },
        {
          connect: (target) => getIosInstanceClient(this.client, target),
          owner: () => simctlOwner(),
          loadDetails: () => loadDeviceDetails(),
          writeDetails: (id, details) => writeDeviceDetails(id, details),
          removeDetails: (id) => removeDeviceDetails(id),
          registerCreated: (instance) => registerCreatedInstance(instance),
          forgetDeleted: (id) => {
            stopDaemon(id);
            clearLastInstanceId(id);
          },
          givenDevices: () => loadGivenDevices(),
          givenAlive: (device) => givenDeviceAlive(device),
          sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
        },
      );
    let code: number;
    try {
      // A device that is gone is a simctl error, never a reason to create a replacement.
      code = await this.withAuth(() => compat().run(rawArgs), { createReplacement: false });
    } catch (err) {
      // Login guidance and other CLI errors keep their own rendering and status.
      if (err && typeof err === 'object' && 'oclif' in err) throw err;
      process.stderr.write(
        `An error was encountered processing the command: ${
          err instanceof Error ? err.message : String(err)
        }\n`,
      );
      code = 1;
    }
    if (code !== 0) this.exit(code);
  }
}

/**
 * Whether a given device's own endpoint still answers its token. The router answers 404 once the
 * instance has ended; any other answer, or none, keeps the device.
 */
async function givenDeviceAlive(device: GivenDevice): Promise<boolean> {
  try {
    const response = await fetch(`${device.apiUrl}/files/list`, {
      headers: { Authorization: `Bearer ${device.token}` },
      signal: AbortSignal.timeout(10_000),
    });
    return response.status !== 404;
  } catch {
    return true;
  }
}
