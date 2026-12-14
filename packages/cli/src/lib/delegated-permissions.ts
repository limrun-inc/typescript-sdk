import { parseSecretEnv, parseSecretFiles, secretReadPermissions } from './secret-env';
import { parseHeaderSecrets } from './tunnel-headers';

/** The permission that gives an instance identity tokens for the customer's own cloud. */
export const identityTokenPermission = 'idtoken:*:create';

export function creationPermissionFlag(flags?: Record<string, unknown>): string | undefined {
  if (flags?.['enable-identity-token']) return '--enable-identity-token';
  return flags?.['permission'] ? '--permission' : undefined;
}

/** Resolve creation-time grants before sending the instance request. */
export function delegatedPermissionsFromFlags(flags: Record<string, unknown>): string[] | undefined {
  const permissions = flags['permission'] as string[] | undefined;
  // The instance's role switches identity tokens on; the daemon then keeps one in a file.
  const explicit =
    flags['enable-identity-token'] ? [...(permissions ?? []), identityTokenPermission] : permissions;
  const secrets = [
    ...secretReadPermissions(parseSecretEnv(flags['env-from-secret'] as string[] | undefined)),
    ...secretReadPermissions(parseSecretFiles(flags['file-from-secret'] as string[] | undefined)),
    // The instance reads header secrets with its own role.
    ...secretReadPermissions(
      parseHeaderSecrets(
        flags['tunnel-header-from-secret'] as string[] | undefined,
        '--tunnel-header-from-secret',
      ),
    ),
    ...secretReadPermissions(
      parseHeaderSecrets(
        flags['egress-header-from-secret'] as string[] | undefined,
        '--egress-header-from-secret',
      ),
    ),
  ];
  const provided =
    explicit === undefined && secrets.length === 0 ? undefined : [...(explicit ?? []), ...secrets];
  const name = flags['upload'] ?? flags['auto-upload'];
  if (typeof name === 'string' && name) {
    if (/[*?]/.test(name))
      throw new Error(
        'Upload names must not contain * or ? because automatic permissions would grant a pattern.',
      );
    if (flags['signed-upload-url']) throw new Error('Use either --upload or --signed-upload-url, not both.');
    const target = `name/${name}`;
    // Named builds create the asset if absent and update its default expiry.
    return [
      ...new Set([
        ...(provided ?? []),
        `asset:${target}:create`,
        `asset:${target}:upload`,
        `asset:${target}:update`,
      ]),
    ];
  }
  return provided === undefined ? undefined : [...new Set(provided)];
}
