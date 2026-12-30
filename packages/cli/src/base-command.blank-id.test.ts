import { Args, Flags } from '@oclif/core';
import { BaseCommand } from './base-command';

class TestCommand extends BaseCommand {
  static override args = { id: Args.string(), xcodeId: Args.string() };
  static override flags = { id: Flags.string() };
  async run(): Promise<void> {}
  read() {
    return this.parse(TestCommand);
  }
}

const read = (...argv: string[]) => new TestCommand(argv, { runHook: async () => ({}) } as never).read();

test.each([[['--id', '']], [['--id=']], [['--id', ' \n']], [['']], [['ios_1', '']]])(
  'refuses the blank instance ID in %j instead of using the last instance',
  async (argv) => {
    await expect(read(...argv)).rejects.toThrow('is blank');
  },
);

test('still accepts an ID, and no ID at all', async () => {
  await expect(read('--id', 'ios_1')).resolves.toMatchObject({ flags: { id: 'ios_1' } });
  await expect(read()).resolves.toMatchObject({ flags: {}, args: {} });
});
