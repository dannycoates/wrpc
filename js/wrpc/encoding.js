/**
 * @fileoverview LEB128 variable-length integer encoding/decoding.
 * Used by the Component Model for encoding integers.
 */

/**
 * Encode an unsigned 32-bit integer as LEB128.
 * @param {number} value - Value to encode (0 to 2^32-1)
 * @returns {Uint8Array} Encoded bytes
 */
export function encodeU32(value) {
  const bytes = [];
  do {
    let byte = value & 0x7f;
    value >>>= 7;
    if (value !== 0) {
      byte |= 0x80;
    }
    bytes.push(byte);
  } while (value !== 0);
  return new Uint8Array(bytes);
}

/**
 * Encode an unsigned 64-bit integer as LEB128.
 * @param {bigint} value - Value to encode (0n to 2^64-1n)
 * @returns {Uint8Array} Encoded bytes
 */
export function encodeU64(value) {
  const bytes = [];
  do {
    let byte = Number(value & 0x7fn);
    value >>= 7n;
    if (value !== 0n) {
      byte |= 0x80;
    }
    bytes.push(byte);
  } while (value !== 0n);
  return new Uint8Array(bytes);
}

/**
 * Encode a signed 32-bit integer as LEB128.
 * @param {number} value - Value to encode (-2^31 to 2^31-1)
 * @returns {Uint8Array} Encoded bytes
 */
export function encodeS32(value) {
  const bytes = [];
  let more = true;
  while (more) {
    let byte = value & 0x7f;
    value >>= 7;
    // Sign bit of byte is second high-order bit (0x40)
    if ((value === 0 && (byte & 0x40) === 0) || (value === -1 && (byte & 0x40) !== 0)) {
      more = false;
    } else {
      byte |= 0x80;
    }
    bytes.push(byte);
  }
  return new Uint8Array(bytes);
}

/**
 * Encode a signed 64-bit integer as LEB128.
 * @param {bigint} value - Value to encode (-2^63 to 2^63-1)
 * @returns {Uint8Array} Encoded bytes
 */
export function encodeS64(value) {
  const bytes = [];
  let more = true;
  while (more) {
    let byte = Number(value & 0x7fn);
    value >>= 7n;
    if ((value === 0n && (byte & 0x40) === 0) || (value === -1n && (byte & 0x40) !== 0)) {
      more = false;
    } else {
      byte |= 0x80;
    }
    bytes.push(byte);
  }
  return new Uint8Array(bytes);
}

/**
 * Decode an unsigned 16-bit LEB128 integer.
 * @param {import('./types.js').ByteReader} reader
 * @returns {Promise<number>}
 * @throws {Error} On overflow or EOF
 */
export async function decodeU16(reader) {
  let result = 0;
  let shift = 0;
  for (let i = 0; i < 3; i++) {
    const byte = await reader.readByte();
    if (shift === 14 && byte > 0x03) {
      throw new Error('wrpc: varint overflows a 16-bit integer');
    }
    if (byte < 0x80) {
      return result | (byte << shift);
    }
    result |= (byte & 0x7f) << shift;
    shift += 7;
  }
  throw new Error('wrpc: varint overflows a 16-bit integer');
}

/**
 * Decode an unsigned 32-bit LEB128 integer.
 * @param {import('./types.js').ByteReader} reader
 * @returns {Promise<number>}
 * @throws {Error} On overflow or EOF
 */
export async function decodeU32(reader) {
  let result = 0;
  let shift = 0;
  for (let i = 0; i < 5; i++) {
    const byte = await reader.readByte();
    if (shift === 28 && byte > 0x0f) {
      throw new Error('wrpc: varint overflows a 32-bit integer');
    }
    if (byte < 0x80) {
      return (result | (byte << shift)) >>> 0; // >>> 0 ensures unsigned
    }
    result |= (byte & 0x7f) << shift;
    shift += 7;
  }
  throw new Error('wrpc: varint overflows a 32-bit integer');
}

/**
 * Decode an unsigned 64-bit LEB128 integer.
 * @param {import('./types.js').ByteReader} reader
 * @returns {Promise<bigint>}
 * @throws {Error} On overflow or EOF
 */
export async function decodeU64(reader) {
  let result = 0n;
  let shift = 0n;
  for (let i = 0; i < 10; i++) {
    const byte = await reader.readByte();
    if (shift === 63n && byte > 0x01) {
      throw new Error('wrpc: varint overflows a 64-bit integer');
    }
    if (byte < 0x80) {
      return result | (BigInt(byte) << shift);
    }
    result |= BigInt(byte & 0x7f) << shift;
    shift += 7n;
  }
  throw new Error('wrpc: varint overflows a 64-bit integer');
}

/**
 * Decode a signed 32-bit LEB128 integer.
 * @param {import('./types.js').ByteReader} reader
 * @returns {Promise<number>}
 * @throws {Error} On overflow or EOF
 */
export async function decodeS32(reader) {
  let result = 0;
  let shift = 0;
  let byte;
  do {
    byte = await reader.readByte();
    result |= (byte & 0x7f) << shift;
    shift += 7;
  } while (byte >= 0x80 && shift < 35);

  if (shift < 32 && (byte & 0x40) !== 0) {
    // Sign extend
    result |= (~0 << shift);
  }
  return result | 0; // Convert to signed 32-bit
}

/**
 * Decode a signed 64-bit LEB128 integer.
 * @param {import('./types.js').ByteReader} reader
 * @returns {Promise<bigint>}
 * @throws {Error} On overflow or EOF
 */
export async function decodeS64(reader) {
  let result = 0n;
  let shift = 0n;
  let byte;
  do {
    byte = await reader.readByte();
    result |= BigInt(byte & 0x7f) << shift;
    shift += 7n;
  } while (byte >= 0x80 && shift < 70n);

  if (shift < 64n && (byte & 0x40) !== 0) {
    // Sign extend - mask to 64 bits
    result |= ((-1n) << shift);
  }
  // Mask to signed 64-bit range
  result = BigInt.asIntN(64, result);
  return result;
}
