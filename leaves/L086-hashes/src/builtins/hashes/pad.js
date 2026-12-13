// L086-hashes helper: Merkle-Damgard padding shared by md5, sha1 and sha256. The message is padded with a 0x80
// byte, zeros, and its bit length in the last 8 bytes of a 64-byte block boundary: little-endian length for md5
// (RFC 1321), big-endian for sha1 and sha256 (FIPS 180-4). The length is written from the byte count, so messages
// past 2^29 bytes still get their true 64-bit bit length (mod 2^64, as the standards say).

export function padMessage(bytes, littleEndianLength) {
  const len = bytes.length;
  const total = len + 9 + ((64 - ((len + 9) % 64)) % 64);
  const out = new Uint8Array(total);
  out.set(bytes);
  out[len] = 0x80;
  const bitsLow = (len << 3) >>> 0;
  const bitsHigh = Math.floor(len / 0x20000000) >>> 0;
  const at = total - 8;
  if (littleEndianLength) {
    out[at] = bitsLow & 0xff;
    out[at + 1] = (bitsLow >>> 8) & 0xff;
    out[at + 2] = (bitsLow >>> 16) & 0xff;
    out[at + 3] = (bitsLow >>> 24) & 0xff;
    out[at + 4] = bitsHigh & 0xff;
    out[at + 5] = (bitsHigh >>> 8) & 0xff;
    out[at + 6] = (bitsHigh >>> 16) & 0xff;
    out[at + 7] = (bitsHigh >>> 24) & 0xff;
  } else {
    out[at] = (bitsHigh >>> 24) & 0xff;
    out[at + 1] = (bitsHigh >>> 16) & 0xff;
    out[at + 2] = (bitsHigh >>> 8) & 0xff;
    out[at + 3] = bitsHigh & 0xff;
    out[at + 4] = (bitsLow >>> 24) & 0xff;
    out[at + 5] = (bitsLow >>> 16) & 0xff;
    out[at + 6] = (bitsLow >>> 8) & 0xff;
    out[at + 7] = bitsLow & 0xff;
  }
  return out;
}

/** The 16 big-endian 32-bit words of the 64-byte block at `offset` in `padded`, into `w`. */
export function blockWordsBE(padded, offset, w) {
  for (let i = 0; i < 16; i += 1) {
    const j = offset + i * 4;
    w[i] = (padded[j] << 24) | (padded[j + 1] << 16) | (padded[j + 2] << 8) | padded[j + 3];
  }
  return w;
}

/** `words` (32-bit ints) as bytes, big-endian (sha1/sha256) or little-endian (md5). */
export function wordsToBytes(words, littleEndian) {
  const out = new Uint8Array(words.length * 4);
  words.forEach((word, i) => {
    const j = i * 4;
    if (littleEndian) {
      out[j] = word & 0xff;
      out[j + 1] = (word >>> 8) & 0xff;
      out[j + 2] = (word >>> 16) & 0xff;
      out[j + 3] = (word >>> 24) & 0xff;
    } else {
      out[j] = (word >>> 24) & 0xff;
      out[j + 1] = (word >>> 16) & 0xff;
      out[j + 2] = (word >>> 8) & 0xff;
      out[j + 3] = word & 0xff;
    }
  });
  return out;
}
