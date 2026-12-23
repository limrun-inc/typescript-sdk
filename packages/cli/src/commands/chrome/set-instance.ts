import { Flags } from '@oclif/core';
import { BaseCommand } from '../../base-command';
import { setLastInstance } from '../../lib/config';
import { buildManualInstanceRecord } from '../../lib/set-instance';

export default class ChromeSetInstance extends BaseCommand {
  static summary = 'Set the Chrome instance targeted by subsequent commands';
  static description =
    'Pin an existing Chrome instance as the target of subsequent `lim chrome` commands using only its API URL and token, with no LIM_API_KEY needed. ' +
    'Made for handing a single browser to a sandboxed agent: the creator passes the URL and token from `lim chrome create --json` (status.apiUrl and status.token). ' +
    'To target the instance without persisting anything, export LIM_CHROME_INSTANCE_URL and LIM_CHROME_INSTANCE_TOKEN instead; commands pick them up directly.';
  static examples = [
    '<%= config.bin %> chrome set-instance --api-url https://<region>.limrun.com/v1/chrome_... --token lim_st_...',
    'LIM_CHROME_INSTANCE_TOKEN=lim_st_... <%= config.bin %> chrome set-instance --api-url https://...',
  ];

  static flags = {
    ...BaseCommand.baseFlags,
    'api-url': Flags.string({
      description: "The instance's API URL (status.apiUrl). Can also be set via LIM_CHROME_INSTANCE_URL.",
      env: 'LIM_CHROME_INSTANCE_URL',
      required: true,
    }),
    token: Flags.string({
      description: "The instance's token (status.token). Can also be set via LIM_CHROME_INSTANCE_TOKEN.",
      env: 'LIM_CHROME_INSTANCE_TOKEN',
      required: true,
    }),
  };

  async run(): Promise<void> {
    const { flags } = await this.parse(ChromeSetInstance);
    this.setParsedFlags(flags);

    const record = buildManualInstanceRecord({
      type: 'chrome',
      apiUrl: flags['api-url'],
      token: flags.token,
    });
    setLastInstance(record);

    if (flags.json) {
      this.outputJson({ id: record.id, type: record.type, apiUrl: record.apiUrl });
      return;
    }
    this.output(`Set ${record.id} as the target Chrome instance${this.scopeSuffix()}.`);
    this.info('Subsequent `lim chrome` commands will use it without an API key.');
  }
}
