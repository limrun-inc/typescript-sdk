import { commandTelemetryProperties } from './command-telemetry';

describe('commandTelemetryProperties', () => {
  it('records flag names without values, and drops undeclared tokens', () => {
    const properties = commandTelemetryProperties({
      id: 'ios:tap',
      commandFlags: {
        id: {},
        json: {},
        daemon: {},
        quiet: { char: 'q', type: 'boolean' },
        name: { char: 'n', type: 'option' },
      },
      // `-qnjfoo` sets --name to `jfoo`, so its tail is a value, not flags.
      argv: ['--id=ios_secret_value', '--json', '--no-daemon', '-qnjfoo', '--constructor', '--', '--id'],
      error: undefined,
      durationMs: 812.4,
      env: { CLAUDECODE: '1' },
      stdoutIsTTY: false,
    });

    expect(properties).toMatchObject({
      operation: 'ios tap',
      flags: 'daemon,id,json,name,quiet',
      outcome: 'succeeded',
      exit_code: 0,
      duration_ms: 812,
      agent: 'claude-code',
      is_ci: false,
      is_tty: false,
    });
    expect(JSON.stringify(properties)).not.toContain('secret');
  });

  it('classifies parse errors, command refusals, help and version screens', () => {
    const parseError = Object.assign(new Error('Unexpected argument'), { parse: {}, oclif: { exit: 2 } });
    expect(
      commandTelemetryProperties({
        id: undefined,
        commandFlags: undefined,
        argv: ['typo'],
        error: parseError,
        durationMs: 5,
        env: {},
      }),
    ).toMatchObject({ operation: 'unknown', outcome: 'failed', exit_code: 2, error_category: 'usage' });

    const refusal = Object.assign(new Error('No instance found'), { oclif: { exit: 2 } });
    expect(
      commandTelemetryProperties({
        id: 'ios:tap',
        commandFlags: {},
        argv: [],
        error: refusal,
        durationMs: 5,
        env: {},
      }),
    ).toMatchObject({ outcome: 'failed', error_category: 'command' });

    expect(
      commandTelemetryProperties({
        id: 'ios',
        commandFlags: undefined,
        argv: [],
        error: undefined,
        durationMs: 5,
        env: {},
      }),
    ).toMatchObject({ operation: 'help', outcome: 'succeeded' });

    expect(
      commandTelemetryProperties({
        id: '--version',
        commandFlags: undefined,
        argv: [],
        error: undefined,
        durationMs: 5,
        env: {},
      }),
    ).toMatchObject({ operation: 'version', outcome: 'succeeded' });

    const exitZero = Object.assign(new Error('EEXIT: 0'), { oclif: { exit: 0 } });
    expect(
      commandTelemetryProperties({
        id: 'version',
        commandFlags: {},
        argv: [],
        error: exitZero,
        durationMs: 5,
        env: {},
      }),
    ).toMatchObject({ outcome: 'succeeded', exit_code: 0, error_category: undefined });
  });
});
