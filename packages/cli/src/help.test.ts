import { Config } from '@oclif/core';
import LimHelp from './help';

test('--help on an unknown command runs the command_not_found hook', async () => {
  const runHook = jest.fn().mockRejectedValue(new Error('from the hook'));
  const config = {
    topicSeparator: ' ',
    pjson: { oclif: {} },
    commandIDs: ['ios:ax:tree'],
    findCommand: () => undefined,
    findTopic: () => undefined,
    runHook,
  } as unknown as Config;

  await expect(new LimHelp(config).showHelp(['ios', 'ax', 'tre', '--help'])).rejects.toThrow('from the hook');
  expect(runHook).toHaveBeenCalledWith('command_not_found', { id: 'ios:ax:tre' });
});
