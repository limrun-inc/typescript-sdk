import fs from 'fs';
import path from 'path';
import { Args, Flags } from '@oclif/core';
import { BaseCommand } from '../../../base-command';

export default class WindowsCaAdd extends BaseCommand {
  static summary = 'Trust a CA certificate on a Windows instance';
  static description =
    "Add a PEM-encoded CA certificate to the guest's machine-wide trusted root store, for example the CA of an " +
    'intercepting proxy you record traffic with. Apps that use the Windows certificate store accept it on their ' +
    'next connection.';
  static examples = [
    '<%= config.bin %> windows ca add ./proxy-ca.pem',
    '<%= config.bin %> windows ca add ./proxy-ca.pem --id <instance-ID>',
  ];

  static args = {
    path: Args.string({ description: 'Local PEM file holding one CA certificate.', required: true }),
  };

  static flags = {
    ...BaseCommand.baseFlags,
    id: Flags.string({ description: 'Windows instance ID. Defaults to the last created Windows instance.' }),
  };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(WindowsCaAdd);
    this.setParsedFlags(flags);
    const localPath = path.resolve(args.path);
    if (!fs.existsSync(localPath)) this.error(`File not found: ${localPath}`);
    const pem = fs.readFileSync(localPath, 'utf8');
    await this.withAuth(async () => {
      const { client } = await this.resolveWindowsClient(flags.id);
      const trusted = await client.addCaCertificate(pem);
      if (flags.json) this.outputJson(trusted);
      else this.output(`Trusted the CA (SHA-256 ${trusted.sha256})`);
    });
  }
}
