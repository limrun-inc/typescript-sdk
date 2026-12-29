import { Args, Flags } from '@oclif/core';
import type Limrun from '@limrun/api';
import { BaseCommand } from '../../base-command';
import { appleSessionFlags } from '../../lib/apple-session';
import { parseDurationSeconds } from '../../lib/duration';

/** Access tokens live at most four hours, and the link stops working with its token. */
const maxTTLSeconds = 4 * 3600;

interface InstallLink {
  id: string;
  installPageUrl: string;
  statusUrl: string;
  expiresAt: string;
}

export default class IosInstallLink extends BaseCommand {
  static summary = 'Create a link that installs an app on a real iPhone';
  static description =
    'Create a private link to a signed device build in asset storage. Opening it in Safari on the iPhone shows an Install button, and a build with the same bundle ID replaces the installed app. ' +
    'The build must be signed with a provisioning profile that lists the iPhone, for example by `lim xcode build --signing-method release-testing --upload <name>`. Register a phone with `lim ios apple register-device` before building. ' +
    'Anyone with the link can download the app until it expires. Simulator builds are refused.';
  static examples = [
    '<%= config.bin %> xcode build . --sdk iphoneos --configuration Release --signing-method release-testing --team-id <team-ID> --upload MyApp.ipa',
    '<%= config.bin %> ios install-link MyApp.ipa',
    '<%= config.bin %> ios install-link MyApp.ipa --ttl 30m --json',
    '<%= config.bin %> ios install-link MyApp.ipa --open-url "myapp://preview/42"',
  ];

  static args = {
    asset: Args.string({ description: 'Asset name or ID of the signed IPA', required: true }),
  };

  static flags = {
    'api-key': BaseCommand.baseFlags['api-key'],
    json: BaseCommand.baseFlags.json,
    quiet: BaseCommand.baseFlags.quiet,
    ttl: Flags.string({
      description: 'How long the link works, as a Go duration (e.g. "30m"), up to 4h.',
      default: '4h',
    }),
    'open-url': Flags.string({
      description:
        "URL the page's Open button launches after the install. Defaults to the app's own URL scheme, when it has one.",
    }),
    'registry-endpoint': {
      ...appleSessionFlags['registry-endpoint'],
      description: 'Registry that serves the link.',
    },
  };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(IosInstallLink);
    this.setParsedFlags(flags);
    const ttlSeconds = parseDurationSeconds(flags.ttl);
    if (ttlSeconds > maxTTLSeconds) this.error('--ttl can be at most 4h.');

    await this.withAuth(async () => {
      const asset = await findAsset(this.client, args.asset);
      // The link carries this token, so it can read this one app and nothing else.
      const { token } = await this.client.accessTokens.create({
        permissions: [`asset:name/${asset.name}:read`, 'device:*:install'],
        ttlSeconds,
      });
      const response = await fetch(new URL('/ios/ota/sessions', flags['registry-endpoint']), {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ assetId: asset.id, ttlSeconds, deepLinkOnCompletion: flags['open-url'] }),
      });
      const body = (await response.json().catch(() => undefined)) as
        | (InstallLink & { message?: string })
        | undefined;
      if (!response.ok || !body) {
        this.error(`Could not create the install link: ${body?.message ?? `HTTP ${response.status}`}`);
      }
      if (flags.quiet && !flags.json) {
        this.output(body.installPageUrl);
        return;
      }
      this.outputResult(
        body,
        `Open in Safari on the iPhone:\n${body.installPageUrl}\n\nWorks until ${new Date(
          body.expiresAt,
        ).toLocaleString()}. Anyone with the link can download the app.`,
      );
    });
  }
}

async function findAsset(client: Limrun, nameOrId: string): Promise<{ id: string; name: string }> {
  if (/^asset_[0-9a-z]{26}$/.test(nameOrId)) return client.assets.get(nameOrId);
  const assets = await client.assets.list({ nameFilter: nameOrId });
  const asset = assets.find((candidate) => candidate.name === nameOrId);
  if (!asset) {
    throw new Error(
      `No asset named ${nameOrId}. Upload a signed build with \`lim xcode build --upload ${nameOrId}\`.`,
    );
  }
  return asset;
}
