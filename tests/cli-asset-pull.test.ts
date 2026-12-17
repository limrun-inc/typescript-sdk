import { assetPullSelector, isAssetId, localAssetFileName } from '../packages/cli/src/lib/asset-pull';

describe('asset pull resolution', () => {
  const assetId = 'asset_01h455vb4pex5vsknk084sn02q';

  test('sends only real asset IDs to the by-ID endpoint', () => {
    expect(isAssetId(assetId)).toBe(true);
    expect(assetPullSelector(assetId)).toEqual({ kind: 'id', id: assetId });
    for (const name of ['my_app.apk', 'release_v2.zip', 'appstore/App', 'asset_ABC']) {
      expect(isAssetId(name)).toBe(false);
      expect(assetPullSelector(name)).toEqual({ kind: 'name', name });
    }
  });

  test('honors an explicit --name over the positional argument', () => {
    expect(assetPullSelector(assetId, 'my_app.apk')).toEqual({ kind: 'name', name: 'my_app.apk' });
    expect(assetPullSelector('ignored', 'my_app.apk')).toEqual({ kind: 'name', name: 'my_app.apk' });
  });

  test.each([
    ['releases/app.ipa', 'app.ipa'],
    ['../../escape.txt', 'escape.txt'],
    ['..\\..\\escape.txt', 'escape.txt'],
    ['/etc/passwd', 'passwd'],
    ['C:\\Users\\limrun\\app.apk', 'app.apk'],
  ])('saves %s inside the output directory as %s', (assetName, expected) => {
    expect(localAssetFileName(assetName)).toBe(expected);
  });

  test.each(['', '.', '..', 'releases/..', 'bad\0name'])('refuses unsafe asset name %p', (assetName) => {
    expect(() => localAssetFileName(assetName)).toThrow('cannot be saved as a local file');
  });
});
