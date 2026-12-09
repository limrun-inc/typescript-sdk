import { sandboxIosFolder } from './sandbox-ios-folder';

const org = (...permissions: string[]) => ({ type: 'organization', permissions });
const login = (...permissions: string[]) => ({
  type: 'user',
  user: { id: 'user_01abc', defaultOrganization: { id: 'org_1' } },
  memberships: [
    { organizationId: 'org_2', role: 'admin', permissions: ['*:*:all'] },
    { organizationId: 'org_1', role: 'member', permissions },
  ],
});

test.each([
  // A credential that may create iOS instances anywhere uses the shared folder.
  [org('*:*:all'), { permission: 'ios:name/shared/xcode-s1/*:all', name: 'shared/xcode-s1' }],
  [
    org('ios:*:all', 'xcode:*:create'),
    { permission: 'ios:name/shared/xcode-s1/*:all', name: 'shared/xcode-s1' },
  ],
  // It cannot name an Xcode instance there, so the sandbox stays unnamed.
  [org('ios:*:all', 'xcode:name/ci/*:all'), { permission: 'ios:name/shared/xcode-s1/*:all' }],
  // A personal key with folder scoped roles holds the person's home and shared: the home wins.
  [
    org('ios:name/users/user_01abc/*:all', 'ios:name/shared/*:all', 'xcode:name/users/user_01abc/*:all'),
    { permission: 'ios:name/users/user_01abc/xcode-s1/*:all', name: 'users/user_01abc/xcode-s1' },
  ],
  // Shared and another folder: shared.
  [
    org('ios:name/shared/*:all', 'ios:name/ci/*:all', 'xcode:*:all'),
    { permission: 'ios:name/shared/xcode-s1/*:all', name: 'shared/xcode-s1' },
  ],
  // One folder it may create iOS instances in.
  [
    org('ios:name/ci/acme/*:all', 'xcode:name/ci/*:all'),
    { permission: 'ios:name/ci/acme/xcode-s1/*:all', name: 'ci/acme/xcode-s1' },
  ],
  // A login uses the person's home folder, with the role's placeholder filled in.
  [
    login('ios:name/users/{user}/*:all', 'xcode:name/users/{user}/*:all'),
    { permission: 'ios:name/users/user_01abc/xcode-s1/*:all', name: 'users/user_01abc/xcode-s1' },
  ],
])('%j gets %j', (who, want) => {
  expect(sandboxIosFolder(who, 's1')).toEqual(want);
});

test.each([
  // Two folders give no single default.
  org('ios:name/a/*:all', 'ios:name/b/*:all'),
  // It may create there but not hand out everything a folder needs.
  org('ios:*:create'),
  org('xcode:*:all'),
  // The login's own organization grants nothing in the home folder.
  login('ios:name/shared/*:all'),
  { type: 'user', memberships: [] },
  { type: 'organization' },
])('%j gets no default', (who) => {
  expect(sandboxIosFolder(who, 's1')).toBeUndefined();
});

test('a folder too long for a name inside it gets no default', () => {
  expect(sandboxIosFolder(org(`ios:name/${'a'.repeat(200)}/*:all`), 's1')).toBeUndefined();
});
