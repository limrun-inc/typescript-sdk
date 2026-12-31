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
        tail: { char: 't', type: 'option' },
        'snapshot-key': { type: 'option', aliases: ['cache-key'] },
      },
      // `-qnjfoo` sets --name to `jfoo`, so its tail is a value, not flags.
      argv: [
        '--id=ios_secret_value',
        '--json',
        '--no-daemon',
        '-qnjfoo',
        '-t2',
        '--cache-key=secret',
        '--constructor',
        '--',
        '--id',
      ],
      error: undefined,
      durationMs: 812.4,
      shell: 'zsh',
      env: { CLAUDECODE: '1', LIM_DEPTH: '2', TERM_PROGRAM: 'iTerm.app' },
      stdoutIsTTY: false,
    });

    expect(properties).toMatchObject({
      operation: 'ios tap',
      flags: ['daemon', 'id', 'json', 'name', 'quiet', 'snapshot-key', 'tail'],
      outcome: 'succeeded',
      exit_code: 0,
      duration_ms: 812,
      agent: 'claude-code',
      is_ci: false,
      is_tty: false,
      is_nested: true,
      shell: 'zsh',
      terminal: 'iTerm.app',
      sample_rate: 0.1,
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

    const killed = Object.assign(new Error('killed'), { oclif: { exit: -1 } });
    expect(
      commandTelemetryProperties({
        id: 'macos:run',
        commandFlags: {},
        argv: [],
        error: killed,
        durationMs: 5,
        env: {},
      }),
    ).toMatchObject({ outcome: 'failed', exit_code: 255 });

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

  it('never sends what was typed before --help', () => {
    const properties = commandTelemetryProperties({
      id: '--api-key=lim_secret',
      commandFlags: undefined,
      argv: ['--help'],
      error: undefined,
      durationMs: 5,
      env: {},
    });
    expect(properties).toMatchObject({ operation: 'help', flags: [] });
    expect(JSON.stringify(properties)).not.toContain('lim_secret');
  });

  it('reports error codes and class names, never text that could carry a value', () => {
    const category = (error: Error) =>
      commandTelemetryProperties({
        id: 'ios:tap',
        commandFlags: {},
        argv: [],
        error,
        durationMs: 1,
        env: {},
      })['error_category'];
    const notAuthenticated = Object.assign(new Error('Not authenticated.'), {
      code: 'not_authenticated',
      oclif: { exit: 2 },
    });
    class RemoteSkillsError extends Error {
      override name = 'RemoteSkillsError';
    }

    expect(category(notAuthenticated)).toBe('not_authenticated');
    expect(category(Object.assign(new Error('x'), { code: 'Failed for /Users/alice' }))).toBe('unknown');
    expect(category(new RemoteSkillsError('https://private.example.test'))).toBe('RemoteSkillsError');
    expect(category(new Error('plain'))).toBe('unknown');
  });

  it('samples only the successes of commands that agents run in loops', () => {
    const rate = (id: string, error?: Error) =>
      commandTelemetryProperties({ id, commandFlags: {}, argv: [], error, durationMs: 1, env: {} })
        .sample_rate;

    for (const id of ['ios:tap', 'ios:ax:tree', 'android:get', 'macos:run', 'ios:tunnel:status']) {
      expect(rate(id)).toBe(0.1);
      expect(rate(id, new Error('boom'))).toBe(1);
    }
    // The same words outside an instance's topic, or inside a longer name, always send.
    for (const id of [
      'ios:create',
      'xcode:build',
      'run',
      'asset:list',
      'ios:set-instance',
      'ios:snapshot:list',
    ]) {
      expect(rate(id)).toBe(1);
    }
    expect(rate('bazel:credentials:get', new Error('boom'))).toBe(0);
  });
});
