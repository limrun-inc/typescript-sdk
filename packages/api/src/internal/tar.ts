const BLOCK = 512;
/** More than any path needs; a corrupt size must not make the reader buffer the whole archive. */
const MAX_EXTENSION_BYTES = 4 * 1024 * 1024;

export type TarEntry = {
  /** As the archive has it: not checked, so it may be absolute or climb out with `..`. */
  name: string;
  type: 'file' | 'directory' | 'symlink' | 'other';
  mode: number;
  mtime: Date;
  /** The target of a symlink, '' for anything else. */
  linkname: string;
  /** The content of a file. What is left unread is skipped when the next entry is asked for. */
  body: AsyncIterable<Buffer>;
};

/** What a pax or GNU extension says about the entry after it, for values its header cannot hold. */
type Extension = { path?: string; linkpath?: string; size?: number };

/**
 * readTar yields the entries of an uncompressed tar as it arrives, reading ustar with the pax and
 * GNU extensions for long names and large files. It throws when the tar is corrupt or ends early.
 */
export async function* readTar(source: AsyncIterable<Buffer>): AsyncGenerator<TarEntry, void, undefined> {
  const chunks = source[Symbol.asyncIterator]();
  let chunk: Buffer = Buffer.alloc(0);

  /** some returns the next bytes, at least one and at most `max`. */
  const some = async (max: number): Promise<Buffer> => {
    while (chunk.length === 0) {
      const next = await chunks.next();
      if (next.done) throw new Error('the tar ends early');
      chunk = next.value;
    }
    const bytes = chunk.subarray(0, max);
    chunk = chunk.subarray(bytes.length);
    return bytes;
  };
  const exactly = async (size: number): Promise<Buffer> => {
    const parts: Buffer[] = [];
    for (let left = size; left > 0; left -= parts[parts.length - 1]!.length) parts.push(await some(left));
    return parts.length === 1 ? parts[0]! : Buffer.concat(parts);
  };

  try {
    let extension: Extension = {};
    for (;;) {
      const header = await exactly(BLOCK);
      if (header.every((byte) => byte === 0)) {
        // Read to the end, so that an error of the transfer still surfaces.
        while (!(await chunks.next()).done);
        return;
      }
      if (octal(header, 148, 8) !== checksum(header)) throw new Error('the tar has a corrupt header');
      const flag = String.fromCharCode(header[156] || 0x30);

      if ('xgLK'.includes(flag)) {
        const size = number(header, 124);
        if (size > MAX_EXTENSION_BYTES) throw new Error('the tar has an oversized extension header');
        const data = await exactly(size);
        await exactly(padding(size));
        if (flag === 'x') extension = { ...extension, ...parsePax(data) };
        // 'g' speaks for every later entry, which a name or a size cannot.
        else if (flag !== 'g') extension[flag === 'L' ? 'path' : 'linkpath'] = text(data, 0, data.length);
        continue;
      }

      const { path, linkpath, size: longSize } = extension;
      extension = {};
      // GNU's own format has other fields where ustar has the prefix.
      const prefix = header.toString('latin1', 257, 263) === 'ustar\0' ? text(header, 345, 155) : '';
      const name = path || (prefix && `${prefix}/`) + text(header, 0, 100);
      const type =
        flag === '5' || (flag === '0' && name.endsWith('/')) ? 'directory'
        : flag === '0' || flag === '7' ? 'file'
        : flag === '2' ? 'symlink'
        : 'other';
      const size = type === 'directory' ? 0 : longSize ?? number(header, 124);
      let left = size;
      const read = async (): Promise<Buffer> => {
        const bytes = await some(left);
        left -= bytes.length;
        return bytes;
      };
      yield {
        name,
        type,
        mode: octal(header, 100, 8) & 0o7777,
        mtime: new Date(number(header, 136) * 1000),
        linkname: linkpath || text(header, 157, 100),
        body: (async function* () {
          while (left > 0) yield await read();
        })(),
      };
      while (left > 0) await read();
      await exactly(padding(size));
    }
  } finally {
    await chunks.return?.();
  }
}

function padding(size: number): number {
  return (BLOCK - (size % BLOCK)) % BLOCK;
}

/** text reads a field that ends at its first NUL, or fills its width. */
function text(buffer: Buffer, offset: number, width: number): string {
  const field = buffer.subarray(offset, offset + width);
  const end = field.indexOf(0);
  return field.toString('utf8', 0, end < 0 ? field.length : end);
}

function octal(buffer: Buffer, offset: number, width: number): number {
  return parseInt(text(buffer, offset, width).trim() || '0', 8);
}

/** number reads a size or a time: octal, or binary with the top bit set when octal is too narrow. */
function number(header: Buffer, offset: number): number {
  const value =
    header[offset]! & 0x80 ? Number(header.readBigInt64BE(offset + 4)) : octal(header, offset, 12);
  if (!Number.isSafeInteger(value) || (offset === 124 && value < 0)) {
    throw new Error('the tar has a corrupt header');
  }
  return value;
}

/** checksum sums the header's bytes, counting the checksum's own eight as spaces. */
function checksum(header: Buffer): number {
  let sum = 8 * 0x20;
  for (let i = 0; i < BLOCK; i++) if (i < 148 || i >= 156) sum += header[i]!;
  return sum;
}

/** parsePax reads records of "<length> <key>=<value>\n", whose length counts the whole record. */
function parsePax(data: Buffer): Extension {
  const extension: Extension = {};
  for (let start = 0; start < data.length; ) {
    const space = data.indexOf(' ', start);
    const end = start + Number(data.toString('latin1', start, Math.max(space, start)));
    const equals = data.indexOf('=', space);
    if (space < 0 || equals < 0 || !(end > equals) || end > data.length) {
      throw new Error('the tar has a corrupt extension header');
    }
    const key = data.toString('utf8', space + 1, equals);
    const value = data.toString('utf8', equals + 1, end - 1);
    if (key === 'path' || key === 'linkpath') {
      if (value.includes('\0')) throw new Error('the tar has a corrupt extension header');
      extension[key] = value;
    }
    if (key === 'size') {
      extension.size = Number(value);
      if (!Number.isSafeInteger(extension.size) || extension.size < 0) {
        throw new Error('the tar has a corrupt extension header');
      }
    }
    start = end;
  }
  return extension;
}
