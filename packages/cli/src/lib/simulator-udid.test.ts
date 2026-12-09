import { decodeTypeIdSuffix, findByUdid, instanceUdid, looksLikeUdid } from './simulator-udid';

describe('instanceUdid', () => {
  it('is the UUID a TypeID instance ID encodes, uppercase', () => {
    // The TypeID specification's example: 01h455vb4pex5vsknk084sn02q is 01890a5d-ac96-774b-bcce-b302099a8057.
    expect(instanceUdid('ios_euna_01h455vb4pex5vsknk084sn02q')).toBe('01890A5D-AC96-774B-BCCE-B302099A8057');
  });

  it('ignores the region, so the UUID alone identifies the instance', () => {
    expect(instanceUdid('ios_usw1_01h455vb4pex5vsknk084sn02q')).toBe(
      instanceUdid('ios_euna_01h455vb4pex5vsknk084sn02q'),
    );
  });

  it('falls back to a stable name-based UUIDv5 for other ID shapes', () => {
    for (const id of [
      'ios_abc123',
      'ios_euna_81h455vb4pex5vsknk084sn02q',
      'ios_euna_01h455vb4pex5vsknk084sn02u',
    ]) {
      const udid = instanceUdid(id);
      expect(looksLikeUdid(udid)).toBe(true);
      expect(udid).toBe(udid.toUpperCase());
      expect(udid[14]).toBe('5');
      expect('89AB').toContain(udid[19]);
      expect(instanceUdid(id)).toBe(udid);
    }
    expect(instanceUdid('ios_abc123')).not.toBe(instanceUdid('ios_abc124'));
  });
});

describe('decodeTypeIdSuffix', () => {
  it('rejects text that is not a 128-bit TypeID suffix', () => {
    expect(decodeTypeIdSuffix('01h455vb4pex5vsknk084sn02')).toBeUndefined();
    expect(decodeTypeIdSuffix('81h455vb4pex5vsknk084sn02q')).toBeUndefined();
    expect(decodeTypeIdSuffix('01h455vb4pex5vsknk084sn02i')).toBeUndefined();
    expect(decodeTypeIdSuffix('00000000000000000000000000')?.toString('hex')).toBe('0'.repeat(32));
    expect(decodeTypeIdSuffix('7zzzzzzzzzzzzzzzzzzzzzzzzz')?.toString('hex')).toBe('f'.repeat(32));
  });
});

describe('findByUdid', () => {
  const items = [
    { metadata: { id: 'ios_euna_01h455vb4pex5vsknk084sn02q' } },
    { metadata: { id: 'ios_euna_01m02anjqredzr42pcn8s8jx90' } },
  ];

  it('finds the instance of a UDID in any case, or of an instance ID', () => {
    expect(findByUdid(items, '01890a5d-ac96-774b-bcce-b302099a8057')).toBe(items[0]);
    expect(findByUdid(items, instanceUdid(items[1]!.metadata.id))).toBe(items[1]);
    expect(findByUdid(items, 'ios_euna_01m02anjqredzr42pcn8s8jx90')).toBe(items[1]);
    expect(findByUdid(items, '00000000-0000-0000-0000-000000000000')).toBeUndefined();
  });
});
