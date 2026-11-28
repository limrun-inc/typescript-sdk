import AndroidRecord from './record';
import { getAndroidInstanceClient } from '../../lib/instance-client-factory';

jest.mock('../../lib/instance-client-factory', () => ({ getAndroidInstanceClient: jest.fn() }));

beforeEach(() => jest.clearAllMocks());

test.each([true, false])('forwards the audio=%s recording option and reports it in JSON', async (audio) => {
  const client = { startRecordingSession: jest.fn().mockResolvedValue('rec-1') };
  const disconnect = jest.fn();
  jest.mocked(getAndroidInstanceClient).mockResolvedValue({ client, disconnect } as never);
  const outputResult = jest.fn();
  const command = Object.assign(Object.create(AndroidRecord.prototype), {
    parse: async () => ({ args: { action: 'start' }, flags: { audio, quality: 5 } }),
    setParsedFlags: jest.fn(),
    withAuth: async (run: () => Promise<void>) => run(),
    resolveAndroidInstance: () => ({ id: 'android_test' }),
    outputResult,
  });
  Object.defineProperty(command, 'client', { value: {} });
  await command.run();
  expect(client.startRecordingSession).toHaveBeenCalledWith({
    recordingId: undefined,
    quality: 5,
    audio,
    persist: undefined,
  });
  expect(outputResult).toHaveBeenCalledWith(
    expect.objectContaining({ recordingId: 'rec-1', audio }),
    'Recording started: rec-1',
  );
  expect(disconnect).toHaveBeenCalledTimes(1);
});
