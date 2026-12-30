import { Args } from '@oclif/core';
import { BaseCommand } from '../base-command';
import { CONFIG_KEYS, writeConfig } from '../lib/config';
import { readStdin } from '../lib/stdin';
import { resetTelemetryIdentity } from '../lib/telemetry';

const setApiKeyFlags = {
  quiet: BaseCommand.baseFlags.quiet,
};

export default class SetApiKey extends BaseCommand {
  static summary = 'Set the stored Limrun API key';
  static description =
    'Store an API key locally, equivalent to completing `lim login` manually. Pipe the key on stdin to keep it out of the process list and shell history.';
  static examples = [
    '<%= config.bin %> set-api-key < key.txt',
    'printf %s "$LIM_KEY" | <%= config.bin %> set-api-key',
    '<%= config.bin %> set-api-key lim_...',
  ];
  static flags = setApiKeyFlags;
  static args = {
    apiKey: Args.string({
      description: 'API key to store. Omit it to read the key from stdin.',
      required: false,
    }),
  };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(SetApiKey);
    this.setParsedFlags(flags);
    if (args.apiKey === undefined && process.stdin.isTTY) {
      this.error(`Pipe the API key on stdin, for example: ${this.config.bin} set-api-key < key.txt`);
    }
    const apiKey = (args.apiKey ?? (await readStdin()).toString('utf8')).trim();
    if (!apiKey) {
      this.error('API key cannot be empty.');
    }
    if (/[\r\n]/.test(apiKey)) {
      this.error('API key must be a single line.');
    }
    writeConfig({ [CONFIG_KEYS.apiKey]: apiKey });
    // The key may belong to another account, and it does not say whose it is.
    resetTelemetryIdentity();
    this.info('API key saved.');
  }
}
