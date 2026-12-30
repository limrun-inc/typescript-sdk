import { Parser } from '@oclif/core';
import ChromeTunnel from '.';
import { buildTunnelServeArgs } from '../../../lib/tunnel-process';

describe('chrome tunnel', () => {
  // --detach starts `lim chrome tunnel --serve` with the flags every product's tunnel takes, so
  // the child must accept them or the detached tunnel never starts.
  test('the detached child parses the arguments the parent starts it with', async () => {
    const args = buildTunnelServeArgs({
      scriptPath: 'lim',
      product: 'chrome',
      instanceId: 'chrome_euc_01m02anjqredzr42pcn8s8jx90',
      owner: 'a'.repeat(32),
      selectors: ['localhost:3000', '*.corp.example'],
      inspect: false,
      harBodyLimit: 1024,
      resetsInactivityTimeout: false,
    });
    expect(args.slice(1, 3)).toEqual(['chrome', 'tunnel']);
    const { flags } = await Parser.parse(args.slice(3), { flags: ChromeTunnel.flags });
    expect(flags.serve).toBe(true);
    expect(flags.selector).toEqual(['localhost:3000', '*.corp.example']);
    expect(flags['reset-inactivity-timeout']).toBe(false);
  });
});
