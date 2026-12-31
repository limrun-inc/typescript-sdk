import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  buildTelemetryRequest,
  captureTelemetryInBackground,
  loginAnonymousId,
  resetTelemetryIdentity,
  sanitizeTelemetryProperties,
  setTelemetryUser,
  telemetryDisabledByEnv,
  telemetryDistinctId,
} from './telemetry';
import { sendTelemetryRequest } from './telemetry-send';

const UUID = '7cbf5b3d-a2bb-4b5f-92d7-48ec09e025f8';

describe('CLI telemetry', () => {
  let tempDir: string;
  let previousDisableTelemetry: string | undefined;
  let previousDoNotTrack: string | undefined;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lim-telemetry-test-'));
    previousDisableTelemetry = process.env['LIM_DISABLE_TELEMETRY'];
    previousDoNotTrack = process.env['DO_NOT_TRACK'];
    delete process.env['LIM_DISABLE_TELEMETRY'];
    delete process.env['DO_NOT_TRACK'];
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
    if (previousDisableTelemetry === undefined) {
      delete process.env['LIM_DISABLE_TELEMETRY'];
    } else {
      process.env['LIM_DISABLE_TELEMETRY'] = previousDisableTelemetry;
    }
    if (previousDoNotTrack !== undefined) process.env['DO_NOT_TRACK'] = previousDoNotTrack;
  });

  it('persists one stable random installation ID', () => {
    const filePath = path.join(tempDir, 'telemetry.json');
    const uuid = jest.fn(() => UUID);

    expect(telemetryDistinctId({ filePath, uuid })).toBe(UUID);
    expect(telemetryDistinctId({ filePath, uuid })).toBe(UUID);
    expect(uuid).toHaveBeenCalledTimes(1);
    expect(JSON.parse(fs.readFileSync(filePath, 'utf8'))).toEqual({
      version: 2,
      installationId: UUID,
    });
  });

  it('counts events toward the logged-in user and sends an installation ID to one login only', () => {
    const filePath = path.join(tempDir, 'telemetry.json');
    const SECOND_UUID = 'a1d6e1c2-3f4b-4c5d-8e9f-0a1b2c3d4e5f';
    const THIRD_UUID = 'c3f8a2b4-5d6e-4f70-9a1b-2c3d4e5f6a7b';
    const uuid = jest
      .fn<string, []>()
      .mockReturnValueOnce(UUID)
      .mockReturnValueOnce(SECOND_UUID)
      .mockReturnValueOnce(THIRD_UUID);

    // A login that does not complete leaves the ID free for the next one.
    expect(telemetryDistinctId({ filePath, uuid })).toBe(UUID);
    expect(loginAnonymousId({ filePath, uuid })).toBe(UUID);
    expect(loginAnonymousId({ filePath, uuid })).toBe(UUID);

    setTelemetryUser('user_first', { filePath, uuid });
    expect(telemetryDistinctId({ filePath, uuid })).toBe('user_first');
    expect(loginAnonymousId({ filePath, uuid })).toBeUndefined();

    // A second account that logs in without a logout takes over the events.
    setTelemetryUser('user_second', { filePath, uuid });
    expect(telemetryDistinctId({ filePath, uuid })).toBe('user_second');

    resetTelemetryIdentity({ filePath });
    expect(telemetryDistinctId({ filePath, uuid })).toBe(SECOND_UUID);
    expect(loginAnonymousId({ filePath, uuid })).toBe(SECOND_UUID);

    // A login whose reply names no user has still used up the ID.
    setTelemetryUser('user_first', { filePath, uuid });
    setTelemetryUser(undefined, { filePath, uuid });
    expect(telemetryDistinctId({ filePath, uuid })).toBe(THIRD_UUID);
  });

  it('builds no request when configuration is unavailable or telemetry is disabled', () => {
    const filePath = path.join(tempDir, 'telemetry.json');

    expect(buildTelemetryRequest('cli_auth_started', {}, { filePath })).toBeUndefined();
    process.env['LIM_DISABLE_TELEMETRY'] = '1';
    expect(
      buildTelemetryRequest(
        'cli_auth_started',
        {},
        { endpoint: 'https://us.i.posthog.com', projectKey: 'phc_public', filePath },
      ),
    ).toBeUndefined();
    expect(fs.existsSync(filePath)).toBe(false);
  });

  const request = { url: 'https://us.i.posthog.com/capture/', body: '{}' };

  it('fails open on network errors', async () => {
    const fetcher = jest
      .fn<ReturnType<typeof fetch>, Parameters<typeof fetch>>()
      .mockRejectedValue(new Error('offline'));

    await expect(sendTelemetryRequest(request, { fetcher })).resolves.toBe(false);
  });

  it('bounds delivery even when the network call never settles', async () => {
    // Like fetch, the request settles only when its signal aborts it.
    const fetcher = jest.fn<ReturnType<typeof fetch>, Parameters<typeof fetch>>(
      (_url, init) =>
        new Promise<Response>(
          (_, reject) => init?.signal?.addEventListener('abort', () => reject(new Error('aborted'))),
        ),
    );

    await expect(sendTelemetryRequest(request, { fetcher, timeoutMs: 5 })).resolves.toBe(false);
  });

  it('redacts sensitive names and values while preserving coarse properties', () => {
    const properties = sanitizeTelemetryProperties({
      entrypoint: 'onboarding',
      skill_count: 2,
      api_key: 'lim_secret',
      repository: 'limrun/private',
      project_path: '/Users/alice/private-project',
      contact: 'alice@example.com',
      documentation: 'https://private.example.test',
    });

    expect(properties).toEqual({ entrypoint: 'onboarding', skill_count: 2 });

    const built = buildTelemetryRequest(
      'cli_command_completed',
      { ...properties, organization_tid: 'org_123' },
      { endpoint: 'https://us.i.posthog.com', projectKey: 'phc_public', installationId: UUID },
    );

    const body = JSON.parse(built!.body) as {
      api_key: string;
      event: string;
      properties: Record<string, unknown>;
    };
    expect(body.api_key).toBe('phc_public');
    expect(body.event).toBe('cli_command_completed');
    expect(body.properties).toMatchObject({
      distinct_id: UUID,
      schema_version: 1,
      source: 'cli',
      entrypoint: 'onboarding',
      skill_count: 2,
      organization_tid: 'org_123',
      $groups: { organization: 'org_123' },
    });
    expect(JSON.stringify(body.properties)).not.toContain('lim_secret');
    expect(JSON.stringify(body.properties)).not.toContain('/Users/alice');
  });

  it('keeps a long list of flag names but drops a list holding a sensitive value', () => {
    const flags = Array.from({ length: 30 }, (_, index) => `snapshot-key-${index}`);
    expect(sanitizeTelemetryProperties({ flags })).toEqual({ flags });
    expect(sanitizeTelemetryProperties({ flags: ['id', '/Users/alice'] })).toEqual({});
  });

  it('keeps only coarse lim run lifecycle properties', () => {
    expect(
      sanitizeTelemetryProperties({
        project_kind: 'expo',
        flow: 'existing_project',
        quiet: false,
        duration_ms: 1234,
        failure_stage: 'build',
        error_category: 'validation',
        project_path: '/Users/alice/private-project',
        error_message: '/Users/alice/private-project failed with a secret',
      }),
    ).toEqual({
      project_kind: 'expo',
      flow: 'existing_project',
      quiet: false,
      duration_ms: 1234,
      failure_stage: 'build',
      error_category: 'validation',
    });
  });

  it('honors DO_NOT_TRACK except when it says tracking is allowed', () => {
    expect(telemetryDisabledByEnv({ DO_NOT_TRACK: '1' })).toBe(true);
    expect(telemetryDisabledByEnv({ DO_NOT_TRACK: 'true' })).toBe(true);
    expect(telemetryDisabledByEnv({ DO_NOT_TRACK: '0' })).toBe(false);
    expect(telemetryDisabledByEnv({ DO_NOT_TRACK: 'false' })).toBe(false);
    expect(telemetryDisabledByEnv({})).toBe(false);
  });

  it('sends from a detached process that carries the prepared request', () => {
    const previousKey = process.env['LIM_POSTHOG_PROJECT_KEY'];
    process.env['LIM_POSTHOG_PROJECT_KEY'] = 'phc_public';
    const child = { on: jest.fn(), unref: jest.fn() };
    const spawner = jest.fn(() => child);
    try {
      captureTelemetryInBackground('cli_command_completed', { operation: 'ios tap' }, spawner as never);
      expect(spawner).toHaveBeenCalledTimes(1);
      const [, , options] = spawner.mock.calls[0] as unknown as [string, string[], any];
      const request = JSON.parse(options.env.LIM_TELEMETRY_REQUEST);
      expect(JSON.parse(request.body)).toMatchObject({
        event: 'cli_command_completed',
        properties: { operation: 'ios tap' },
      });
      expect(child.unref).toHaveBeenCalled();
    } finally {
      if (previousKey === undefined) delete process.env['LIM_POSTHOG_PROJECT_KEY'];
      else process.env['LIM_POSTHOG_PROJECT_KEY'] = previousKey;
    }
  });
});
