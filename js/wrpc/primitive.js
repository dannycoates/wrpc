/**
 * @fileoverview Primitive type encoding/decoding for wRPC.
 * Implements read/write functions for all WIT primitive types.
 */

import { encodeU32, encodeU64, encodeS32, encodeS64, decodeU16, decodeU32, decodeU64, decodeS32, decodeS64 } from './encoding.js';

// ============================================================================
// Boolean
// ============================================================================

/**
 * Read a boolean value.
 * @param {import('./types.js').ByteReader} reader
 * @returns {Promise<boolean>}
 */
export async function readBool(reader) {
  const byte = await reader.readByte();
  return byte !== 0;
}

/**
 * Write a boolean value.
 * @param {boolean} value
 * @param {import('./types.js').ByteWriter} writer
 * @returns {Promise<void>}
 */
export async function writeBool(value, writer) {
  await writer.writeByte(value ? 1 : 0);
}

// ============================================================================
// Unsigned integers
// ============================================================================

/**
 * Read an unsigned 8-bit integer.
 * @param {import('./types.js').ByteReader} reader
 * @returns {Promise<number>}
 */
export async function readU8(reader) {
  return reader.readByte();
}

/**
 * Write an unsigned 8-bit integer.
 * @param {number} value
 * @param {import('./types.js').ByteWriter} writer
 * @returns {Promise<void>}
 */
export async function writeU8(value, writer) {
  await writer.writeByte(value & 0xff);
}

/**
 * Read an unsigned 16-bit integer (LEB128 encoded).
 * @param {import('./types.js').ByteReader} reader
 * @returns {Promise<number>}
 */
export async function readU16(reader) {
  return decodeU16(reader);
}

/**
 * Write an unsigned 16-bit integer (LEB128 encoded).
 * @param {number} value
 * @param {import('./types.js').ByteWriter} writer
 * @returns {Promise<number>} Bytes written
 */
export async function writeU16(value, writer) {
  const bytes = encodeU32(value); // u16 fits in u32 encoding
  await writer.write(bytes);
  return bytes.length;
}

/**
 * Read an unsigned 32-bit integer (LEB128 encoded).
 * @param {import('./types.js').ByteReader} reader
 * @returns {Promise<number>}
 */
export async function readU32(reader) {
  return decodeU32(reader);
}

/**
 * Write an unsigned 32-bit integer (LEB128 encoded).
 * @param {number} value
 * @param {import('./types.js').ByteWriter} writer
 * @returns {Promise<number>} Bytes written
 */
export async function writeU32(value, writer) {
  const bytes = encodeU32(value);
  await writer.write(bytes);
  return bytes.length;
}

/**
 * Read an unsigned 64-bit integer (LEB128 encoded).
 * @param {import('./types.js').ByteReader} reader
 * @returns {Promise<bigint>}
 */
export async function readU64(reader) {
  return decodeU64(reader);
}

/**
 * Write an unsigned 64-bit integer (LEB128 encoded).
 * @param {bigint} value
 * @param {import('./types.js').ByteWriter} writer
 * @returns {Promise<number>} Bytes written
 */
export async function writeU64(value, writer) {
  const bytes = encodeU64(value);
  await writer.write(bytes);
  return bytes.length;
}

// ============================================================================
// Signed integers
// ============================================================================

/**
 * Read a signed 8-bit integer.
 * @param {import('./types.js').ByteReader} reader
 * @returns {Promise<number>}
 */
export async function readS8(reader) {
  const byte = await reader.readByte();
  // Convert to signed
  return byte > 127 ? byte - 256 : byte;
}

/**
 * Write a signed 8-bit integer.
 * @param {number} value
 * @param {import('./types.js').ByteWriter} writer
 * @returns {Promise<void>}
 */
export async function writeS8(value, writer) {
  await writer.writeByte(value & 0xff);
}

/**
 * Read a signed 16-bit integer (LEB128 encoded).
 * @param {import('./types.js').ByteReader} reader
 * @returns {Promise<number>}
 */
export async function readS16(reader) {
  const value = await decodeS32(reader);
  // Validate range
  if (value < -32768 || value > 32767) {
    throw new Error(`Value ${value} overflows signed 16-bit integer`);
  }
  return value;
}

/**
 * Write a signed 16-bit integer (LEB128 encoded).
 * @param {number} value
 * @param {import('./types.js').ByteWriter} writer
 * @returns {Promise<number>} Bytes written
 */
export async function writeS16(value, writer) {
  const bytes = encodeS32(value);
  await writer.write(bytes);
  return bytes.length;
}

/**
 * Read a signed 32-bit integer (LEB128 encoded).
 * @param {import('./types.js').ByteReader} reader
 * @returns {Promise<number>}
 */
export async function readS32(reader) {
  return decodeS32(reader);
}

/**
 * Write a signed 32-bit integer (LEB128 encoded).
 * @param {number} value
 * @param {import('./types.js').ByteWriter} writer
 * @returns {Promise<number>} Bytes written
 */
export async function writeS32(value, writer) {
  const bytes = encodeS32(value);
  await writer.write(bytes);
  return bytes.length;
}

/**
 * Read a signed 64-bit integer (LEB128 encoded).
 * @param {import('./types.js').ByteReader} reader
 * @returns {Promise<bigint>}
 */
export async function readS64(reader) {
  return decodeS64(reader);
}

/**
 * Write a signed 64-bit integer (LEB128 encoded).
 * @param {bigint} value
 * @param {import('./types.js').ByteWriter} writer
 * @returns {Promise<number>} Bytes written
 */
export async function writeS64(value, writer) {
  const bytes = encodeS64(value);
  await writer.write(bytes);
  return bytes.length;
}

// ============================================================================
// Floating point
// ============================================================================

/**
 * Read a 32-bit float (little-endian IEEE 754).
 * @param {import('./types.js').ByteReader} reader
 * @returns {Promise<number>}
 */
export async function readF32(reader) {
  const buf = new Uint8Array(4);
  let read = 0;
  while (read < 4) {
    const n = await reader.read(buf.subarray(read));
    if (n === 0) throw new Error('EOF reading f32');
    read += n;
  }
  const view = new DataView(buf.buffer);
  return view.getFloat32(0, true); // little-endian
}

/**
 * Write a 32-bit float (little-endian IEEE 754).
 * @param {number} value
 * @param {import('./types.js').ByteWriter} writer
 * @returns {Promise<void>}
 */
export async function writeF32(value, writer) {
  const buf = new ArrayBuffer(4);
  const view = new DataView(buf);
  view.setFloat32(0, value, true); // little-endian
  await writer.write(new Uint8Array(buf));
}

/**
 * Read a 64-bit float (little-endian IEEE 754).
 * @param {import('./types.js').ByteReader} reader
 * @returns {Promise<number>}
 */
export async function readF64(reader) {
  const buf = new Uint8Array(8);
  let read = 0;
  while (read < 8) {
    const n = await reader.read(buf.subarray(read));
    if (n === 0) throw new Error('EOF reading f64');
    read += n;
  }
  const view = new DataView(buf.buffer);
  return view.getFloat64(0, true); // little-endian
}

/**
 * Write a 64-bit float (little-endian IEEE 754).
 * @param {number} value
 * @param {import('./types.js').ByteWriter} writer
 * @returns {Promise<void>}
 */
export async function writeF64(value, writer) {
  const buf = new ArrayBuffer(8);
  const view = new DataView(buf);
  view.setFloat64(0, value, true); // little-endian
  await writer.write(new Uint8Array(buf));
}

// ============================================================================
// Character
// ============================================================================

/**
 * Read a Unicode character (encoded as u32 code point).
 * @param {import('./types.js').ByteReader} reader
 * @returns {Promise<string>}
 */
export async function readChar(reader) {
  const codePoint = await decodeU32(reader);
  return String.fromCodePoint(codePoint);
}

/**
 * Write a Unicode character (encoded as u32 code point).
 * @param {string} value - Single character string
 * @param {import('./types.js').ByteWriter} writer
 * @returns {Promise<number>} Bytes written
 */
export async function writeChar(value, writer) {
  const codePoint = value.codePointAt(0);
  if (codePoint === undefined) {
    throw new Error('Cannot write empty string as char');
  }
  return writeU32(codePoint, writer);
}

// ============================================================================
// String
// ============================================================================

/**
 * Read a string (length-prefixed UTF-8).
 * @param {import('./types.js').ByteReader} reader
 * @returns {Promise<string>}
 */
export async function readString(reader) {
  const length = await decodeU32(reader);
  if (length === 0) {
    return '';
  }
  const buf = new Uint8Array(length);
  let read = 0;
  while (read < length) {
    const n = await reader.read(buf.subarray(read));
    if (n === 0) throw new Error('EOF reading string');
    read += n;
  }
  const decoder = new TextDecoder('utf-8');
  return decoder.decode(buf);
}

/**
 * Write a string (length-prefixed UTF-8).
 * @param {string} value
 * @param {import('./types.js').ByteWriter} writer
 * @returns {Promise<number>} Total bytes written
 */
export async function writeString(value, writer) {
  const encoder = new TextEncoder();
  const bytes = encoder.encode(value);
  const lengthBytes = encodeU32(bytes.length);
  await writer.write(lengthBytes);
  await writer.write(bytes);
  return lengthBytes.length + bytes.length;
}

// ============================================================================
// Byte array (list<u8> optimization)
// ============================================================================

/**
 * Read a byte array (length-prefixed).
 * @param {import('./types.js').ByteReader} reader
 * @returns {Promise<Uint8Array>}
 */
export async function readBytes(reader) {
  const length = await decodeU32(reader);
  if (length === 0) {
    return new Uint8Array(0);
  }
  const buf = new Uint8Array(length);
  let read = 0;
  while (read < length) {
    const n = await reader.read(buf.subarray(read));
    if (n === 0) throw new Error('EOF reading bytes');
    read += n;
  }
  return buf;
}

/**
 * Write a byte array (length-prefixed).
 * @param {Uint8Array} value
 * @param {import('./types.js').ByteWriter} writer
 * @returns {Promise<number>} Total bytes written
 */
export async function writeBytes(value, writer) {
  const lengthBytes = encodeU32(value.length);
  await writer.write(lengthBytes);
  await writer.write(value);
  return lengthBytes.length + value.length;
}
