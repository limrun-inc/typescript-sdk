import { Flags } from '@oclif/core';
import { type ChromeInstanceCreateParams } from '@limrun/api/resources/chrome-instances';
import { BaseCommand } from '../../base-command';
import { chromeCdpUrl } from '../../lib/chrome-cdp';
import { delegatedPermissionsFromFlags } from '../../lib/delegated-permissions';
import { registerCreatedInstance } from '../../lib/config';
import { parseLabels } from '../../lib/formatting';

export default class ChromeCreate extends BaseCommand {
  static summary = 'Create a new Chrome instance';
  static description =
    'Create a Chrome browser in the cloud and wait until it is ready. Drive it by connecting a Chrome DevTools ' +
    'Protocol client, such as Playwright or Puppeteer, to the CDP URL with the instance token as a Bearer ' +
    'Authorization header. The token is status.token in the --json output.';

  static examples = [
    '<%= config.bin %> chrome create',
    '<%= config.bin %> chrome create --json',
    '<%= config.bin %> chrome create --jurisdiction eu',
    '<%= config.bin %> chrome create --label env=dev --display-name checkout-test --inactivity-timeout 10m',
    '<%= config.bin %> chrome create --name team/preview --reuse-if-exists',
  ];

  static flags = {
    ...BaseCommand.baseFlags,
    ...BaseCommand.permissionFlags,
    name: Flags.string({
      description:
        'Immutable name that works like a folder path, for example team/preview. A permission can target the ' +
        'name or a folder it lies in. Default: the instance ID inside your default folder',
    }),
    'display-name': Flags.string({
      description: 'Human-friendly display name shown in listings',
    }),
    jurisdiction: Flags.string({
      description:
        'Jurisdiction the instance must be created in. Creation fails when no region in the jurisdiction has capacity.',
      options: ['us', 'eu'],
    }),
    'hard-timeout': Flags.string({
      description: "Hard timeout (e.g. 1m, 10m, 3h). Default: the organization's Chrome default",
    }),
    'inactivity-timeout': Flags.string({
      description: "Inactivity timeout (e.g. 1m, 10m, 3h). Default: the organization's Chrome default",
    }),
    label: Flags.string({
      description: 'Metadata label in key=value format. Repeat to attach multiple labels.',
      multiple: true,
    }),
    'reuse-if-exists': Flags.boolean({
      description:
        'Return a running instance with the same --name, or whose labels exactly match --label, instead of ' +
        'creating one; needs --name or at least one --label',
      default: false,
    }),
  };

  async run(): Promise<void> {
    const { flags } = await this.parse(ChromeCreate);
    this.setParsedFlags(flags);

    await this.withAuth(async () => {
      const labels = parseLabels(flags.label);
      const metadata = {
        ...(flags.name && { name: flags.name }),
        ...(flags['display-name'] && { displayName: flags['display-name'] }),
        ...(labels && { labels }),
      };
      const params: ChromeInstanceCreateParams = {
        wait: true,
        reuseIfExists: flags['reuse-if-exists'] || undefined,
        spec: {
          role: { permissions: delegatedPermissionsFromFlags(flags) ?? [] },
          ...(flags.jurisdiction && { jurisdiction: flags.jurisdiction as 'us' | 'eu' }),
          ...(flags['hard-timeout'] && { hardTimeout: flags['hard-timeout'] }),
          ...(flags['inactivity-timeout'] && { inactivityTimeout: flags['inactivity-timeout'] }),
        },
        ...(Object.keys(metadata).length > 0 && { metadata }),
      };
      const instance = await this.client.chromeInstances.create(params);
      registerCreatedInstance(instance);
      const id = instance.metadata.id;
      const cdpUrl = chromeCdpUrl(instance.status.apiUrl);

      if (flags.json) {
        this.outputJson({ ...instance, ...(cdpUrl && { cdpUrl }) });
        return;
      }
      this.output(`Created Chrome instance: ${id}`);
      if (cdpUrl) this.output(`CDP URL: ${cdpUrl}`);
      this.output(`Region: ${instance.spec.region}`);
      this.output(`Get its token with: lim chrome get ${id} --json`);
      this.output(`Delete with: lim chrome delete ${id}`);
    });
  }
}
