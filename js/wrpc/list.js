/**
 * @fileoverview List type encoding/decoding for wRPC.
 * Lists are encoded as length-prefixed sequences.
 */

import { decodeU32 } from './encoding.js';
import { writeU32, readBytes, writeBytes } from './primitive.js';

/**
 * Read a list of values.
 * @template T
 * @param {import('./types.js').IndexReader} reader
 * @param {function(import('./types.js').IndexReader): Promise<T>} decodeElement - Function to decode each element
 * @returns {Promise<T[]>}
 */
export async function readList(reader, decodeElement) {
  const length = await decodeU32(reader);
  const result = new Array(length);
  for (let i = 0; i < length; i++) {
    result[i] = await decodeElement(reader);
  }
  return result;
}

/**
 * Write a list of values.
 * @template T
 * @param {T[]} list
 * @param {import('./types.js').ByteWriter} writer
 * @param {function(T, import('./types.js').ByteWriter): Promise<void>} encodeElement - Function to encode each element
 * @returns {Promise<void>}
 */
export async function writeList(list, writer, encodeElement) {
  await writeU32(list.length, writer);
  for (const item of list) {
    await encodeElement(item, writer);
  }
}

/**
 * Read a list of bytes (optimized for list<u8>).
 * @param {import('./types.js').ByteReader} reader
 * @returns {Promise<Uint8Array>}
 */
export { readBytes as readByteList };

/**
 * Write a list of bytes (optimized for list<u8>).
 * @param {Uint8Array} bytes
 * @param {import('./types.js').ByteWriter} writer
 * @returns {Promise<number>}
 */
export { writeBytes as writeByteList };
