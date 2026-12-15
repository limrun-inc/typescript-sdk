import { assertDistinctHeaderNames, parseHeaderSecrets, parseTunnelHeaders } from './tunnel-headers';

describe('parseTunnelHeaders', () => {
  test('returns undefined without entries', () => {
    expect(parseTunnelHeaders(undefined)).toBeUndefined();
    expect(parseTunnelHeaders([])).toBeUndefined();
  });

  test('splits at the first colon and trims the name and the value', () => {
    expect(
      parseTunnelHeaders([
        'X-Run-Id: run-4812',
        '  X-Callback :  https://ci.example.com:8443/hooks  ',
        'X-Empty:',
      ]),
    ).toEqual({
      'X-Run-Id': 'run-4812',
      'X-Callback': 'https://ci.example.com:8443/hooks',
      'X-Empty': '',
    });
  });

  test('names an entry without a colon by position instead of echoing it', () => {
    const call = () => parseTunnelHeaders(['X-Run-Id: run-4812', 'X-Token sk-live-supersecret']);
    expect(call).toThrow("--tunnel-header #2 must look like 'Name: value'.");
    expect(call).not.toThrow(/sk-live-supersecret/);
  });

  test('rejects an empty name without echoing the entry', () => {
    for (const entry of [': sk-live-supersecret', '   : sk-live-supersecret']) {
      const call = () => parseTunnelHeaders([entry]);
      expect(call).toThrow("--tunnel-header #1 must look like 'Name: value'.");
      expect(call).not.toThrow(/sk-live-supersecret/);
    }
  });

  test('rejects duplicate names regardless of case, naming the header but not the value', () => {
    const call = () => parseTunnelHeaders(['X-Run-Id: sk-live-one', 'x-run-id: sk-live-two']);
    expect(call).toThrow('Duplicate --tunnel-header name "x-run-id".');
    expect(call).not.toThrow(/sk-live/);
  });

  test('leaves reserved names and other header rules to the API', () => {
    const headers = parseTunnelHeaders(['Host: example.com', '__proto__: x']);
    expect(Object.keys(headers ?? {})).toEqual(['Host', '__proto__']);
  });

  test('names the given flag in its errors', () => {
    expect(() => parseTunnelHeaders(['X-Run-Id'], '--egress-header')).toThrow(
      "--egress-header #1 must look like 'Name: value'.",
    );
    expect(() => parseTunnelHeaders(['A: 1', 'a: 2'], '--egress-header')).toThrow(
      'Duplicate --egress-header name "a".',
    );
  });
});

describe('parseHeaderSecrets', () => {
  test('returns undefined without entries', () => {
    expect(parseHeaderSecrets(undefined, '--tunnel-header-from-secret')).toBeUndefined();
  });

  test('maps names to secret TIDs or name/ targets, adding name/ to a bare name', () => {
    expect(
      parseHeaderSecrets(
        [' Authorization = proxy-key', 'X-Team=name/team/id', 'X-Tid=secret_0123456789abcdefghjkmnpqrs'],
        '--tunnel-header-from-secret',
      ),
    ).toEqual({
      Authorization: 'name/proxy-key',
      'X-Team': 'name/team/id',
      'X-Tid': 'secret_0123456789abcdefghjkmnpqrs',
    });
  });

  test('rejects an entry without a name, a secret or with a wildcard', () => {
    for (const entry of ['Authorization', '=proxy-key', 'Authorization=', 'Authorization=name/proxy-*']) {
      expect(() => parseHeaderSecrets([entry], '--egress-header-from-secret')).toThrow(
        "--egress-header-from-secret #1 must look like 'Name=name/<secret>', with an exact secret name.",
      );
    }
  });

  test('rejects duplicate names regardless of case', () => {
    expect(() => parseHeaderSecrets(['A=one', 'a=two'], '--tunnel-header-from-secret')).toThrow(
      'Duplicate --tunnel-header-from-secret name "a".',
    );
  });
});

test('assertDistinctHeaderNames rejects a name given as a value and as a secret, regardless of case', () => {
  expect(() =>
    assertDistinctHeaderNames(
      { 'X-A': '1' },
      '--egress-header',
      { 'X-B': 'name/b' },
      '--egress-header-from-secret',
    ),
  ).not.toThrow();
  expect(() =>
    assertDistinctHeaderNames(
      { 'x-a': '1' },
      '--egress-header',
      { 'X-A': 'name/a' },
      '--egress-header-from-secret',
    ),
  ).toThrow('Header "X-A" is in both --egress-header and --egress-header-from-secret.');
});
