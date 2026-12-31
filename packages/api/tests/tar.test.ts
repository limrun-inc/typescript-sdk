import { Readable } from 'stream';
import * as tarStream from 'tar-stream';
import { readTar } from '../src/internal/tar';

type Packed = { header: Parameters<tarStream.Pack['entry']>[0]; body?: Buffer };

async function pack(entries: Packed[]): Promise<Buffer> {
  const tar = tarStream.pack();
  for (const { header, body } of entries) tar.entry(header, body ?? '');
  tar.finalize();
  const chunks: Buffer[] = [];
  for await (const chunk of tar) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks);
}

/** pieces hands out `data` a few bytes at a time, so that every field gets split somewhere. */
function pieces(data: Buffer, size: number): Readable {
  return Readable.from(
    (function* () {
      for (let i = 0; i < data.length; i += size) yield data.subarray(i, i + size);
    })(),
  );
}

async function read(source: AsyncIterable<Buffer>) {
  const entries = [];
  for await (const { body, mtime, ...entry } of readTar(source)) {
    const chunks: Buffer[] = [];
    for await (const chunk of body) chunks.push(chunk);
    entries.push({ ...entry, mtime: mtime.getTime(), body: Buffer.concat(chunks).toString('latin1') });
  }
  return entries;
}

/** block is one header as GNU tar writes it, with its checksum. */
function block(fields: { name: string; type: string; size?: string | Buffer }): Buffer {
  const header = Buffer.alloc(512);
  header.write(fields.name, 0);
  header.write('0000644\0', 100);
  if (Buffer.isBuffer(fields.size)) fields.size.copy(header, 124);
  else header.write(fields.size ?? '00000000000', 124);
  header.write('00000000000', 136);
  header.write(fields.type, 156);
  header.write('ustar  \0', 257);
  header.fill(' ', 148, 156);
  const sum = header.reduce((total, byte) => total + byte, 0);
  header.write(`${sum.toString(8).padStart(6, '0')}\0 `, 148);
  return header;
}
const padded = (body: string) => Buffer.concat([Buffer.from(body), Buffer.alloc(512 - (body.length % 512))]);
const end = Buffer.alloc(1024);

const mtime = new Date('2026-12-30T10:00:00Z');
const long = `${'deep/'.repeat(60)}çığ 文.txt`;

test.each([1, 7, 512, 65536])('reads what tar-stream writes, %i bytes at a time', async (size) => {
  const tar = await pack([
    { header: { name: 'src/', type: 'directory', mode: 0o750, mtime } },
    { header: { name: 'src/run', mode: 0o755, mtime }, body: Buffer.from('#!/bin/sh') },
    { header: { name: 'empty', mode: 0o600, mtime } },
    { header: { name: 'block', mode: 0o644, mtime }, body: Buffer.alloc(512, 'b') },
    {
      header: { name: `${'p'.repeat(90)}/${'n'.repeat(90)}`, mode: 0o644, mtime },
      body: Buffer.from('ustar'),
    },
    { header: { name: long, mode: 0o644, mtime }, body: Buffer.from('pax') },
    { header: { name: 'link', type: 'symlink', linkname: long, mode: 0o777, mtime } },
    { header: { name: 'pipe', type: 'fifo', mode: 0o644, mtime } },
  ]);
  const entry = { mode: 0o644, linkname: '', mtime: mtime.getTime(), body: '' };
  expect(await read(pieces(tar, size))).toEqual([
    { ...entry, name: 'src/', type: 'directory', mode: 0o750 },
    { ...entry, name: 'src/run', type: 'file', mode: 0o755, body: '#!/bin/sh' },
    { ...entry, name: 'empty', type: 'file', mode: 0o600 },
    { ...entry, name: 'block', type: 'file', body: 'b'.repeat(512) },
    { ...entry, name: `${'p'.repeat(90)}/${'n'.repeat(90)}`, type: 'file', body: 'ustar' },
    { ...entry, name: long, type: 'file', body: 'pax' },
    { ...entry, name: 'link', type: 'symlink', mode: 0o777, linkname: long },
    { ...entry, name: 'pipe', type: 'other' },
  ]);
});

test('reads the long names and binary sizes of GNU tar', async () => {
  const size = Buffer.alloc(12);
  size[0] = 0x80;
  size[11] = 5;
  const octal = (value: number) => value.toString(8).padStart(11, '0');
  const tar = Buffer.concat([
    block({ name: '././@LongLink', type: 'L', size: octal(long.length + 1) }),
    padded(`${long.replace(/[^ -~]/g, 'x')}\0`),
    block({ name: 'cut', type: '0', size }),
    padded('hello'),
    block({ name: 'next', type: '0' }),
    end,
  ]);
  expect((await read(pieces(tar, 100))).map(({ name, body }) => [name, body])).toEqual([
    [long.replace(/[^ -~]/g, 'x'), 'hello'],
    ['next', ''],
  ]);
});

test('skips the content nobody read and ends the source when the reader stops', async () => {
  const tar = await pack([
    { header: { name: 'a' }, body: Buffer.alloc(5000) },
    { header: { name: 'b' }, body: Buffer.alloc(5000) },
    { header: { name: 'c' }, body: Buffer.alloc(5000) },
  ]);
  const source = pieces(tar, 1000);
  const names = [];
  for await (const entry of readTar(source)) {
    names.push(entry.name);
    if (entry.name === 'b') break;
  }
  expect(names).toEqual(['a', 'b']);
  expect(source.destroyed).toBe(true);
});

test('refuses a tar that is cut anywhere, or corrupt', async () => {
  const tar = await pack([{ header: { name: long }, body: Buffer.alloc(700, 'x') }]);
  // The end is two empty blocks, of which one is enough.
  for (let length = 0; length <= tar.length - 1024; length += 256) {
    await expect(read(pieces(tar.subarray(0, length), 512))).rejects.toThrow('ends early');
  }
  const corrupt = Buffer.from(tar);
  corrupt[3]! ^= 1;
  await expect(read(pieces(corrupt, 512))).rejects.toThrow('corrupt header');
});

test('passes on an error of the source', async () => {
  const source = Readable.from(
    (async function* () {
      yield Buffer.alloc(100);
      throw new Error('connection lost');
    })(),
  );
  await expect(read(source)).rejects.toThrow('connection lost');
});

/** extended is an empty file "plain" after an extension header with one pax record. */
function extended(type: 'x' | 'g', keyValue: string): Buffer {
  const rest = keyValue.length + 2;
  const record = `${rest + String(rest + 1).length} ${keyValue}\n`;
  const size = record.length.toString(8).padStart(11, '0');
  return Buffer.concat([
    block({ name: 'pax', type, size }),
    padded(record),
    block({ name: 'plain', type: '0' }),
    end,
  ]);
}

test('takes a name only from the extension header of its own entry', async () => {
  const names = async (tar: Buffer) => (await read(pieces(tar, 512))).map(({ name }) => name);
  expect(await names(extended('x', 'path=longer'))).toEqual(['longer']);
  expect(await names(extended('x', 'path='))).toEqual(['plain']);
  expect(await names(extended('g', 'path=longer'))).toEqual(['plain']);
  await expect(names(extended('x', 'path=a\0bcde'))).rejects.toThrow('corrupt extension header');
});

test('never reads a damaged tar as something else than tar-stream does', async () => {
  const tar = await pack([
    { header: { name: 'dir/', type: 'directory', mtime } },
    { header: { name: long, mtime }, body: Buffer.alloc(900, 'x') },
    { header: { name: 'link', type: 'symlink', linkname: long, mtime } },
    { header: { name: 'last', mtime }, body: Buffer.from('last') },
  ]);
  const theirs = async (source: Readable) => {
    const extract = tarStream.extract();
    source.pipe(extract);
    const entries = [];
    for await (const entry of extract) {
      const chunks: Buffer[] = [];
      for await (const chunk of entry) chunks.push(chunk as Buffer);
      entries.push([
        entry.header.name,
        entry.header.linkname ?? '',
        Buffer.concat(chunks).toString('latin1'),
      ]);
    }
    return entries;
  };
  let seed = 1;
  const random = (below: number) => (seed = (seed * 48271) % 2147483647) % below;
  let accepted = 0;
  for (let i = 0; i < 2000; i++) {
    const damaged = Buffer.from(tar);
    // Past the first empty block nothing is read.
    damaged[random(tar.length - 512)] = random(256);
    const ours = await read(pieces(damaged, 700)).catch(() => undefined);
    if (!ours) continue;
    accepted++;
    expect(ours.map(({ name, linkname, body }) => [name, linkname, body])).toEqual(
      await theirs(pieces(damaged, 700)),
    );
  }
  // Damage to the content of a file goes unnoticed in any tar.
  expect(accepted).toBeGreaterThan(100);
});
