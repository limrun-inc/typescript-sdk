import { Flags } from '@oclif/core';
import {
  listAppleTeams,
  type AppleRelayWebSocketClient,
  type AppleTeam,
  type SigningSecretStore,
} from '@limrun/apple-auth';
import prompts from 'prompts';
import {
  appleSessionAddress,
  connectAppleSession,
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
export interface AppleSessionContext {
  relay: AppleRelayWebSocketClient;
  team?: AppleTeam;
  /** The organization's Limrun secret storage; Apple keys and certificates land there. */
  store: SigningSecretStore;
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
  store: SigningSecretStore,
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
    if (!selectTeam) return await action({ relay, store });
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
    return await action({ relay, team, store });
  } finally {
    session.close();
  }
}
