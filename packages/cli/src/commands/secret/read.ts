import { Args, Flags } from '@oclif/core';
import { writeFile } from 'node:fs/promises';
import { BaseCommand } from '../../base-command';
import { macosGuestAgent, readMacosGuestSecret } from '../../lib/macos-guest-secrets';
import { secretTarget } from '../../lib/secret-input';

export default class SecretRead extends BaseCommand {
  static summary = 'Read a secret value directly from Google';
  static description =
    'Writes exact bytes to stdout with no added newline, or creates a private file with --output. --json returns base64 data. Requires secret read permission; values never pass through Limrun APIs. ' +
    "Inside a Limrun macOS instance, reads with the instance's role and needs no login; --api-key reads as yourself instead.";
  static args = { target: Args.string({ required: true, description: 'Secret ID or exact name' }) };
  static flags = {
    ...BaseCommand.readOnlyFlags,
    output: Flags.string({ description: 'Create an output file with mode 0600; refuses to overwrite' }),
  };
  static examples = [
    '<%= config.bin %> secret read npm/token',
    '<%= config.bin %> secret read npm/config --output .npmrc',
  ];
  async run(): Promise<void> {
    const { args, flags } = await this.parse(SecretRead);
    this.setParsedFlags(flags);
    const target = secretTarget(args.target);
    const write = async (bytes: Uint8Array) => {
      try {
        if (flags.output) {
          await writeFile(flags.output, bytes, { mode: 0o600, flag: 'wx' });
          this.outputResult({ ok: true, target, path: flags.output }, `Saved secret to ${flags.output}.`);
        } else if (flags.json)
          this.outputJson({ encoding: 'base64', data: Buffer.from(bytes).toString('base64') });
        else
          await new Promise<void>((resolve, reject) =>
            process.stdout.write(bytes, (error) => (error ? reject(error) : resolve())),
          );
      } finally {
        bytes.fill(0);
      }
    };
    const agent = macosGuestAgent(flags['api-key']);
    if (agent) {
      let bytes: Buffer;
      try {
        bytes = await readMacosGuestSecret(agent, target);
      } catch (err) {
        return this.error(err instanceof Error ? err.message : String(err));
      }
      return write(bytes);
    }
    await this.withAuth(async () => write(await this.client.secrets.read(target)));
  }
}
