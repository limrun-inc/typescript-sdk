import { Flags } from '@oclif/core';
import {
  fetchAppleAccountSession,
  listAppleTeams,
  type AppleRelayWebSocketClient,
  type AppleTeam,
  type SigningSecretStore,
} from '@limrun/apple-auth';
import prompts from 'prompts';
import type { LimrunSigningSecretStore } from './limrun-signing-store';
import {
  appleSessionAddress,
  connectAppleSession,
  prepareAppleSessionAddress,
  signInAppleSession,
  type AppleSessionAddress,
  type AppleSessionConnection,
} from './apple-session-daemon';

export const appleSessionFlags = {
  account: Flags.string({ description: 'Apple Account email address.' }),
  'team-id': Flags.string({
    description: 'Apple Developer team ID. Prompts when several teams are available.',
  }),
  'registry-endpoint': Flags.string({
    description: 'Registry hosting the Apple relay.',
    env: 'LIM_REGISTRY_ENDPOINT',
    default: 'https://registry.limrun.com',
  }),
};
/** Secret storage that can also save a value only when the name is still free. */
export type AppleSecretStore = SigningSecretStore & Pick<LimrunSigningSecretStore, 'create'>;

export interface AppleSessionContext {
  relay: AppleRelayWebSocketClient;
  /** The signed-in Apple Account and when its session ends, in epoch milliseconds. */
  session: { account: string; expiresAt: number };
  team?: AppleTeam;
  /** The organization's Limrun secret storage; Apple keys and certificates land there. */
  store: AppleSecretStore;
}
type AppleSessionFlags = { account?: string; 'team-id'?: string; 'registry-endpoint': string };

const promptOptions = {
  onCancel: () => {
    throw new Error('Apple sign-in cancelled.');
  },
};

/** The running session for this registry, unless it belongs to another account than --account. */
async function runningSession(
  address: AppleSessionAddress,
  account: string | undefined,
): Promise<AppleSessionConnection | undefined> {
  const session = await connectAppleSession(address.running);
  if (!session) return undefined;
  try {
    const status = await session.status();
    if (!account || status.account.trim().toLowerCase() === account.trim().toLowerCase()) return session;
  } catch {}
  session.close();
  return undefined;
}

async function signIn(
  relayToken: () => Promise<string>,
  flags: AppleSessionFlags,
  address: AppleSessionAddress,
): Promise<void> {
  if (!process.stdin.isTTY) throw new Error('Apple sign-in requires an interactive terminal.');
  // Fail on an unusable socket folder before the user types a password.
  prepareAppleSessionAddress(address);
  const answers = await prompts(
    [
      {
        type: flags.account ? null : 'text',
        name: 'account',
        message: 'Apple Account email',
        validate: (value: string) => !!value.trim(),
      },
      {
        type: 'password',
        name: 'password',
        message: 'Apple Account password',
        validate: (value: string) => !!value,
      },
    ],
    promptOptions,
  );
  try {
    await signInAppleSession({
      registryApiUrl: flags['registry-endpoint'],
      token: await relayToken(),
      account: flags.account ?? answers.account,
      password: answers.password,
      address,
      verificationCode: async () => {
        const { code } = await prompts(
          {
            type: 'password',
            name: 'code',
            message: 'Apple verification code',
            validate: (value: string) => /^\d{6}$/.test(value),
          },
          promptOptions,
        );
        return code;
      },
    });
  } finally {
    delete answers.password;
  }
}

/**
 * Runs action with a signed-in Apple session. A sign-in stays open in a background process for
 * 15 minutes, so later commands reuse it without asking for the password again. The session
 * lives only in memory; nothing is saved.
 */
export async function withAppleSession<T>(
  relayToken: () => Promise<string>,
  store: AppleSecretStore,
  flags: AppleSessionFlags,
  action: (context: AppleSessionContext) => Promise<T>,
  selectTeam = true,
): Promise<T> {
  const address = appleSessionAddress(flags['registry-endpoint']);
  let session = await runningSession(address, flags.account);
  if (!session) {
    await signIn(relayToken, flags, address);
    session = await connectAppleSession(address.listen);
    if (!session) throw new Error('The Apple session ended right after sign-in. Try again.');
  }
  try {
    const relay = session.relay;
    const status = await session.status();
    const current = { account: status.account, expiresAt: status.expiresAt };
    if (!selectTeam) return await action({ relay, session: current, store });
    const teams = await listAppleTeams({ relay });
    if (!teams.length) throw new Error('This Apple Account has no Developer teams.');
    let team = flags['team-id'] ? teams.find((team) => team.teamId === flags['team-id']) : undefined;
    if (flags['team-id'] && !team)
      throw new Error('The requested team is not available to this Apple Account.');
    if (!team && teams.length === 1) team = teams[0];
    if (!team) {
      if (!process.stdin.isTTY)
        throw new Error('This Apple Account has several Developer teams. Pass --team-id.');
      const { teamId } = await prompts(
        {
          type: 'select',
          name: 'teamId',
          message: 'Apple Developer team',
          choices: teams.map((team) => ({
            title: `${team.name ?? team.teamId} (${team.teamId})`,
            value: team.teamId,
          })),
        },
        promptOptions,
      );
      team = teams.find((team) => team.teamId === teamId)!;
    }
    return await action({ relay, session: current, team, store });
  } finally {
    session.close();
  }
}

type AppStoreConnectProvider = { providerId?: string | number; name?: string };

/**
 * The App Store Connect provider for a team. Apple's team list carries no provider ID and App
 * Store Connect lists providers without team IDs, so this takes the only provider, or the one
 * named like the team.
 */
export async function appStoreConnectProviderId(
  relay: AppleRelayWebSocketClient,
  team: AppleTeam,
): Promise<string> {
  if (team.providerId) return team.providerId;
  const response = await fetchAppleAccountSession(relay);
  if (response.status < 200 || response.status >= 300)
    throw new Error(`Could not read the App Store Connect session: HTTP ${response.status}.`);
  const session = response.body as
    | { provider?: AppStoreConnectProvider; availableProviders?: AppStoreConnectProvider[] }
    | undefined;
  const providers =
    session?.availableProviders?.length ? session.availableProviders
    : session?.provider ? [session.provider]
    : [];
  const id = (provider?: AppStoreConnectProvider) =>
    provider?.providerId === undefined || provider.providerId === '' ?
      undefined
    : String(provider.providerId);
  const normalize = (name?: string) => (name ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
  const matches =
    providers.length === 1 ?
      providers
    : providers.filter(
        (provider) => normalize(provider.name) && normalize(provider.name) === normalize(team.name),
      );
  const providerId = matches.length === 1 ? id(matches[0]) : undefined;
  if (providerId) return providerId;
  const names = providers.map((provider) => provider.name).filter(Boolean);
  throw new Error(
    `Could not match team ${team.teamId}${
      team.name ? ` (${team.name})` : ''
    } to an App Store Connect provider. ` +
      `Providers on this Apple Account: ${names.length ? names.join(', ') : 'none'}.`,
  );
}
