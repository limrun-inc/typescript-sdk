import { Flags } from '@oclif/core';

/** Activity flag shared by `ios tunnel`, `android tunnel` and `tunnel run`. */
export const tunnelActivityFlags = {
  'reset-inactivity-timeout': Flags.boolean({
    description:
      "Count tunnel traffic as instance activity, which resets the instance's inactivity timeout. " +
      'Without either flag the instance does not count it, because tunnel traffic such as a dev ' +
      'server polling the app does not mean anyone is using the device. Use ' +
      '--reset-inactivity-timeout when tunnel traffic alone should keep the instance alive.',
    allowNo: true,
  }),
};
