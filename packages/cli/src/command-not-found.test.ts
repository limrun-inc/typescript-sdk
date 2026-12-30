import { Config } from '@oclif/core';
import commandNotFound from './command-not-found';

const commands = ['login', 'ios:ax:tap', 'ios:ax:tree', 'ios:delete', 'ios:open-url'];
const topics = ['ios', 'ios:ax'];
const config = {
  bin: 'lim',
  commands: [...commands.map((id) => ({ id, hidden: false })), { id: 'ios:element-tree', hidden: true }],
  findTopic: (name: string) => topics.find((topic) => topic === name),
} as unknown as Config;

async function messageFor(id: string): Promise<string> {
  const error = (message: string) => {
    throw new Error(message);
  };
  return commandNotFound.call({ error } as never, { id, config } as never).then(
    () => '',
    (err: Error) => err.message,
  );
}

test.each([
  [
    'ios:ax:tre',
    '`lim ios ax tre` is not a command. Did you mean `lim ios ax tree`? See `lim ios ax --help`.',
  ],
  // The words after the unknown one are its arguments, here a URL that oclif joined with colons.
  [
    'ios:opn-url:https://a.b',
    '`lim ios opn-url` is not a command. Did you mean `lim ios open-url`? See `lim ios --help`.',
  ],
  // The closest command deletes the instance, so a loose match must not be offered.
  ['ios:describe', '`lim ios describe` is not a command. See `lim ios --help`.'],
  ['ios:element-tre', '`lim ios element-tre` is not a command. See `lim ios --help`.'],
  ['lgin', '`lim lgin` is not a command. Did you mean `lim login`? See `lim --help`.'],
])('%s', async (id, message) => {
  await expect(messageFor(id)).resolves.toBe(message);
});
