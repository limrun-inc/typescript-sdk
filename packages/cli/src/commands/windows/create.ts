import { Flags } from '@oclif/core';
import { type WindowsInstanceCreateParams } from '@limrun/api/resources/windows-instances';
import { BaseCommand } from '../../base-command';
import { openInBrowser } from '../../lib/browser';
import { createdInstanceOutput } from '../../lib/create-output';
import { registerCreatedInstance } from '../../lib/config';
import { parseLabels } from '../../lib/formatting';

export default class WindowsCreate extends BaseCommand {
  static summary = 'Create a new Windows instance';
  static description =
    'Create a Windows virtual machine in the cloud and wait until it is ready. Open it in the console to see and control its desktop.';

  static examples = [
    '<%= config.bin %> windows create',
    '<%= config.bin %> windows create --no-open',
    '<%= config.bin %> windows create --size 6c23g --jurisdiction eu',
    '<%= config.bin %> windows create --label env=dev --display-name review-pc --inactivity-timeout 30m',
    '<%= config.bin %> windows create --name team/preview --reuse-if-exists',
  ];

  static flags = {
    ...BaseCommand.baseFlags,
    size: Flags.string({
      description:
        'Size of the guest, named for its vCPUs and GiB of memory: 4c15g is 4 vCPUs and 15 GiB. Default: 4c15g',
      options: ['4c11g', '4c15g', '6c23g', '6c31g'],
    }),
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
      options: ['us', 'eu', 'as'],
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

    await this.withAuth(async () => {
      const labels = parseLabels(flags.label);
      const metadata = {
        ...(flags.name && { name: flags.name }),
        ...(flags['display-name'] && { displayName: flags['display-name'] }),
        ...(labels && { labels }),
      };
      const params: WindowsInstanceCreateParams = {
        wait: true,
        reuseIfExists: flags['reuse-if-exists'] || undefined,
        spec: {
          // A Windows instance reads no assets, so its role delegates nothing.
          role: { permissions: [] },
          ...(flags.size && { size: flags.size as NonNullable<WindowsInstanceCreateParams.Spec['size']> }),
          ...(flags.jurisdiction && { jurisdiction: flags.jurisdiction as 'us' | 'eu' | 'as' }),
          ...(flags['hard-timeout'] && { hardTimeout: flags['hard-timeout'] }),
          ...(flags['inactivity-timeout'] && { inactivityTimeout: flags['inactivity-timeout'] }),
        },
        ...(Object.keys(metadata).length > 0 && { metadata }),
      };
      const instance = await this.client.windowsInstances.create(params);
      const consoleUrl = this.consoleStreamUrl(instance.metadata.id);
      registerCreatedInstance(instance);

      if (flags.open && !this.shouldSuppressInfo()) {
        if (await openInBrowser(consoleUrl)) {
          this.info('Opened the console in your browser.');
        }
      }

      if (flags.json) {
        this.outputJson(createdInstanceOutput(instance, consoleUrl));
        return;
      }
      this.output(`Created Windows instance: ${instance.metadata.id}`);
      this.output(`Console URL: ${consoleUrl}`);
      this.output(`Region: ${instance.spec.region}`);
      this.output(`Delete with: lim windows delete ${instance.metadata.id}`);
    });
  }
}
