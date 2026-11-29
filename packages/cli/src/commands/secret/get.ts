import { Args, Flags } from '@oclif/core';
import type { SecretMetadata } from '@limrun/api/resources/secrets';
import { BaseCommand } from '../../base-command';
import { renderTable } from '../../lib/formatting';
import { secretTarget } from '../../lib/secret-input';
import { formatSecretMetadata, parseSecretFilter } from '../../lib/secret-filter';

export default class SecretGet extends BaseCommand {
  static summary = 'Get secret metadata, or list visible secrets';
  static description =
    'Returns metadata only. Use secret read to fetch a value. Filter a listing by --name, --type and --metadata; ' +
    '* matches any run of characters and ? matches one. Every filter must match. Listing is paginated using --limit and --offset, ' +
    'which apply after filtering.';
  static aliases = ['secret:list'];
  static examples = [
    '<%= config.bin %> secret list --type appleProvisioningProfile --metadata bundleIDs=com.example.app',
    "<%= config.bin %> secret list --name 'TEAM/*' --metadata expirationDate",
    "<%= config.bin %> secret list --metadata registry=npm --metadata 'scope=@example*'",
  ];
  static args = { target: Args.string({ description: 'Secret ID or exact name. Omit to list.' }) };
  static flags = {
    ...BaseCommand.readOnlyFlags,
    limit: Flags.integer({ min: 1, max: 100, default: 50 }),
    offset: Flags.integer({ min: 0, max: 100000, default: 0 }),
    name: Flags.string({ description: 'Name to list: exact, or a pattern with * and ?' }),
    type: Flags.string({ description: 'Secret type to list, such as appleCertificate; accepts * and ?' }),
    metadata: Flags.string({
      description:
        'Metadata condition KEY=VALUE, or KEY to require the key. VALUE accepts * and ?; a list matches when any element does. Repeat to require several.',
      multiple: true,
      multipleNonGreedy: true,
    }),
  };
  async run(): Promise<void> {
    const { args, flags } = await this.parse(SecretGet);
    this.setParsedFlags(flags);
    if (args.target && (flags.name !== undefined || flags.type !== undefined || flags.metadata)) {
      this.error('Filters apply to listing. Omit the secret name to list.');
    }
    let filter;
    try {
      filter = parseSecretFilter(flags);
    } catch (err) {
      return this.error(err instanceof Error ? err.message : String(err));
    }
    await this.withAuth(async () => {
      if (args.target) {
        const secret = await this.client.secrets.get(secretTarget(args.target));
        this.outputResult(secret, JSON.stringify(secret, null, 2));
        return;
      }
      let result: { secrets: SecretMetadata[] };
      if (filter.clientSide) {
        // The server filters only by exact name, so page through everything once.
        const matched: SecretMetadata[] = [];
        for (let offset = 0; ; offset += 100) {
          const { secrets } = await this.client.secrets.list({
            limit: 100,
            offset,
            ...(filter.serverName ? { nameFilter: filter.serverName } : {}),
          });
          matched.push(...secrets.filter(filter.matches));
          if (secrets.length < 100) break;
        }
        result = { secrets: matched.slice(flags.offset, flags.offset + flags.limit) };
      } else {
        result = await this.client.secrets.list({
          limit: flags.limit,
          offset: flags.offset,
          ...(filter.serverName ? { nameFilter: filter.serverName } : {}),
        });
      }
      this.outputResult(
        result,
        result.secrets.length ?
          renderTable(
            ['Name', 'Type', 'State', 'Created', 'Metadata'],
            result.secrets.map((secret) => [
              secret.name,
              secret.type,
              secret.state,
              secret.createdAt.slice(0, 10),
              formatSecretMetadata(secret.metadata),
            ]),
          )
        : 'No secrets found.',
      );
    });
  }
}
