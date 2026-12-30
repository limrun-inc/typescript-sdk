import { isAssetId, localAssetFileName } from '../packages/cli/src/lib/asset-pull';

describe('asset pull resolution', () => {
  const assetId = 'asset_01h455vb4pex5vsknk084sn02q';

  test('tells an asset ID from a name', () => {
    expect(isAssetId(assetId)).toBe(true);
    for (const name of ['my_app.apk', 'release_v2.zip', 'appstore/App', 'asset_ABC']) {
      expect(isAssetId(name)).toBe(false);
    }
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
