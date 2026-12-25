import { randomBytes } from 'node:crypto';
import type { WhoAmIBody } from './backend';

/**
 * The iOS folder a new Xcode sandbox gets so `xcrun simctl create` works inside it: a folder of its own
 * inside the creator's default folder, which is where the creator's instances land when they name none.
 */
export interface SandboxIosFolder {
  /** The permission to add to the sandbox's role, `ios:name/<folder>/*:all`. */
  permission: string;
  /** The sandbox's own name, the same as the folder, when the creator may name an Xcode instance there. */
  name?: string;
}

/** A folder target is at most this long, so that a name inside it has room for an instance ID. */
const MAX_FOLDER_LENGTH = 208;

/**
 * Works out the default iOS folder for a sandbox the caller creates, or returns undefined when there is
 * none: the caller's default folder is unclear, or the caller cannot hand out a folder in it.
 *
 * The default folder is the person's home folder `users/<id>` when the caller holds it, the shared folder
 * when it holds that, and otherwise the one folder it may create iOS instances in. A login names the
 * person, and a personal key in an organization with folder scoped roles holds their home folder, so
 * both pick it; a key that holds every iOS instance picks `shared`.
 */
export function sandboxIosFolder(
  who: WhoAmIBody,
  slug = randomBytes(4).toString('hex'),
): SandboxIosFolder | undefined {
  const held = heldPermissions(who);
  if (!held) return undefined;
  const home = defaultFolder(who, held);
  if (!home) return undefined;
  const folder = `${home}/xcode-${slug}`;
  if (folder.length > MAX_FOLDER_LENGTH) return undefined;
  const permission = `ios:name/${folder}/*:all`;
  if (!held.some((p) => coversTarget(p, 'ios', `name/${folder}/*`, 'all'))) return undefined;
  const namable = held.some((p) => coversTarget(p, 'xcode', `name/${folder}`, 'create'));
  return namable ? { permission, name: folder } : { permission };
}

interface Held {
  resource: string;
  target: string;
  action: string;
}

function heldPermissions(who: WhoAmIBody): Held[] | undefined {
  let raw: string[] | undefined;
  if (who.type === 'user') {
    // A login works in the person's default organization.
    const userId = who.user?.id;
    const membership = who.memberships?.find((m) => m.organizationId === who.user?.defaultOrganization?.id);
    // A role names the person's own folders with a placeholder for their ID.
    raw =
      userId ?
        (membership?.permissions ?? membership?.scopes)?.map((p) => p.split('{user}').join(userId))
      : undefined;
  } else {
    raw = who.permissions ?? who.scopes;
  }
  return raw?.map(parse).filter((p): p is Held => p !== undefined);
}

function defaultFolder(who: WhoAmIBody, held: Held[]): string | undefined {
  if (who.type === 'user') return who.user?.id ? `users/${who.user.id}` : undefined;
  const creates = held.filter((p) => grants(p, 'ios', 'create'));
  const folders = [
    ...new Set(
      creates.flatMap((p) =>
        p.target.startsWith('name/') && p.target.endsWith('/*') ? [p.target.slice(5, -2)] : [],
      ),
    ),
  ];
  const homes = folders.filter((f) => /^users\/[^/]+$/.test(f));
  if (homes.length === 1) return homes[0];
  if (creates.some((p) => p.target === '*') || folders.includes('shared')) return 'shared';
  return folders.length === 1 ? folders[0] : undefined;
}

function parse(permission: string): Held | undefined {
  const first = permission.indexOf(':');
  const last = permission.lastIndexOf(':');
  if (first <= 0 || last === first) return undefined;
  return {
    resource: permission.slice(0, first),
    target: permission.slice(first + 1, last),
    action: permission.slice(last + 1),
  };
}

function grants(p: Held, resource: string, action: string): boolean {
  return (p.resource === resource || p.resource === '*') && (p.action === action || p.action === 'all');
}

/** Mirrors the server: `*` covers every target, a folder covers itself and everything inside it. */
function coversTarget(p: Held, resource: string, target: string, action: string): boolean {
  if (!grants(p, resource, action)) return false;
  if (p.target === '*' || p.target === target) return true;
  if (!p.target.startsWith('name/') || !p.target.endsWith('/*')) return false;
  return target.startsWith(`${p.target.slice(0, -2)}/`);
}
