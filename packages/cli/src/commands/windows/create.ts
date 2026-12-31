import { Flags } from '@oclif/core';
import { type WindowsInstanceCreateParams } from '@limrun/api/resources/windows-instances';
import { BaseCommand } from '../../base-command';
import { openInBrowser } from '../../lib/browser';
import { createdInstanceOutput } from '../../lib/create-output';
import { delegatedPermissionsFromFlags } from '../../lib/delegated-permissions';
import { registerCreatedInstance } from '../../lib/config';
import { parseLabels } from '../../lib/formatting';
import { managedProxyFlagHelp, proxyMismatch, requestedProxy, savedProxyNames } from '../../lib/proxy';
import { desktopSnapshotFlags } from '../../lib/cache-flags';
import {
  desktopSnapshotFromFlags,
  desktopSnapshotPermissions,
  restoreDesktopSnapshot,
} from '../../lib/desktop-snapshot';

export default class WindowsCreate extends BaseCommand {
  static summary = 'Create a new Windows instance';
  static description =
    'Create a Windows virtual machine in the cloud and wait until it is ready. Open it in the console to see and control its desktop.';

  static examples = [
    '<%= config.bin %> windows create',
    '<%= config.bin %> windows create --no-open',
    '<%= config.bin %> windows create --jurisdiction eu',
    '<%= config.bin %> windows create --label env=dev --display-name review-pc --inactivity-timeout 30m',
    '<%= config.bin %> windows create --name team/preview --reuse-if-exists',
    "<%= config.bin %> windows create --permission 'idtoken:*:create'",
    '<%= config.bin %> windows create --snapshot-key my-pc --snapshot-restore-keys "my-pc,base-pc"',
    '<%= config.bin %> windows create --snapshot-key my-pc --snapshot-exclude-paths "~\\**\\node_modules,C:\\work\\build"',
  ];

  static flags = {
    ...BaseCommand.baseFlags,
    ...BaseCommand.permissionFlags,
    ...desktopSnapshotFlags('windows'),
    proxy: Flags.string({
      description:
        'A proxy for the instance, fixed for its whole life: managed for the residential proxy that ' +
        'Limrun runs, or the name of a proxy of your own, created with lim proxy create. The guest ' +
        "sends a saved proxy's domains through it. Managed, and a proxy saved with --all-traffic, carry " +
        'every TCP connection it opens to a public IPv4 address; UDP other than DNS is dropped, DNS ' +
        'lookups still leave from Limrun, and there is no IPv6. If the proxy fails, those connections ' +
        'fail: nothing leaves directly. Limrun enables managed per organization. A saved proxy that is ' +
        'itself named managed keeps that name. ' +
        '--reuse-if-exists returns only an instance on the same proxy with the same domains.',
      exclusive: ['residential-proxy'],
    }),
    'residential-proxy': Flags.boolean({
      description: managedProxyFlagHelp.residential,
      default: false,
      exclusive: ['proxy'],
    }),
    'proxy-country': Flags.string({ description: managedProxyFlagHelp.country }),
    name: Flags.string({
      description:
        'Immutable name that works like a folder path, for example team/preview. A permission can target the ' +
        'name or a folder it lies in. Default: the instance ID inside your default folder',
    }),
    'display-name': Flags.string({
      description: 'Human-friendly display name shown in listings and the console',
    }),
    jurisdiction: Flags.string({
      description:
        'Jurisdiction the instance must be created in. Creation fails when no region in the jurisdiction has capacity.',
      options: ['us', 'eu'],
    }),
    'hard-timeout': Flags.string({
      description: "Hard timeout (e.g. 1m, 10m, 3h). Default: the organization's Windows default",
    }),
    'inactivity-timeout': Flags.string({
      description: "Inactivity timeout (e.g. 1m, 10m, 3h). Default: the organization's Windows default",
    }),
    label: Flags.string({
      description: 'Metadata label in key=value format. Repeat to attach multiple labels.',
      multiple: true,
    }),
    open: Flags.boolean({
      description: 'Open the Console URL in your browser once the instance is ready. Use --no-open to skip.',
      default: true,
      allowNo: true,
    }),
    'reuse-if-exists': Flags.boolean({
      description:
        'Return a running instance with the same --name, or whose labels exactly match --label, instead of ' +
        'creating one; needs --name or at least one --label',
      default: false,
    }),
  };

  async run(): Promise<void> {
    const { flags } = await this.parse(WindowsCreate);
    this.setParsedFlags(flags);
    // A Windows snapshot is an asset: the instance's role grants it, and the CLI restores it once the
    // instance is ready and names the key the instance saves under at termination.
    const snapshot = desktopSnapshotFromFlags(flags);
    if (snapshot && flags['reuse-if-exists']) {
      this.info('A reused instance keeps the permissions it was created with.');
    }

    await this.withAuth(async () => {
      const labels = parseLabels(flags.label, (line) => this.warn(line));
      const metadata = {
        ...(flags.name && { name: flags.name }),
        ...(flags['display-name'] && { displayName: flags['display-name'] }),
        ...(labels && { labels }),
      };
      const requested = await requestedProxy(flags, () => savedProxyNames(this.client));
      if (requested.note) this.info(requested.note);
      const params: WindowsInstanceCreateParams = {
        wait: true,
        reuseIfExists: flags['reuse-if-exists'] || undefined,
        spec: {
          role: {
            permissions: [
              ...(delegatedPermissionsFromFlags(this.parsedFlags ?? {}) ?? []),
              ...(snapshot ? desktopSnapshotPermissions(snapshot) : []),
            ],
          },
          ...(flags.jurisdiction && { jurisdiction: flags.jurisdiction as 'us' | 'eu' }),
          ...(flags['hard-timeout'] && { hardTimeout: flags['hard-timeout'] }),
          ...(flags['inactivity-timeout'] && { inactivityTimeout: flags['inactivity-timeout'] }),
          ...(requested.proxy && { proxy: requested.proxy }),
        },
        ...(Object.keys(metadata).length > 0 && { metadata }),
      };
      const instance = await this.client.windowsInstances.create(params);
      // The published SDK's Windows type predates proxies; the API reports them all the same.
      const mismatch = proxyMismatch(
        'windows',
        instance as Parameters<typeof proxyMismatch>[1],
        requested.proxy,
        requested.country,
      );
      if (mismatch) this.error(mismatch);
      const consoleUrl = this.consoleStreamUrl(instance.metadata.id);
      registerCreatedInstance(instance);

      if (snapshot) {
        const guest = await this.client.windowsInstances.createClient({ instance, logLevel: 'none' });
        try {
          // The guest restores at most once: a reused instance that already restored keeps its disk,
          // and the request reports that earlier restore instead of running another.
          await restoreDesktopSnapshot(
            'windows',
            guest,
            snapshot,
            (line) => this.info(line),
            (line) => this.warn(line),
          );
        } catch (err) {
          // The instance runs and bills; say which one, so the caller can use or delete it.
          this.error(
            `Disk snapshot restore failed: ${err instanceof Error ? err.message : String(err)}\n` +
              `Windows instance ${instance.metadata.id} is running: ${consoleUrl}\n` +
              `Delete it with: lim windows delete ${instance.metadata.id}`,
          );
        } finally {
          guest.disconnect();
        }
      }

      if (flags.open && !this.shouldSuppressInfo()) {
        if (await openInBrowser(consoleUrl)) {
          this.info('Opened the console in your browser.');
        }
      }

      if (flags.json) {
        this.outputJson(createdInstanceOutput(instance, consoleUrl));
        return;
      }
      if (this.isQuietEnabled()) {
        this.output(instance.metadata.id);
        return;
      }
      this.output(`Created Windows instance: ${instance.metadata.id}`);
      this.output(`Console URL: ${consoleUrl}`);
      this.output(`Region: ${instance.spec.region}`);
      this.output(`Delete with: lim windows delete ${instance.metadata.id}`);
    });
  }
}
