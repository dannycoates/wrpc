/**
 * @fileoverview Option type encoding/decoding for wRPC.
 * Options are encoded with a status byte (0=none, 1=some) followed by the value if some.
 */

/**
 * Read the option status byte.
 * @param {import('./types.js').ByteReader} reader
 * @returns {Promise<boolean>} true if some, false if none
 */
export async function readOptionStatus(reader) {
  const status = await reader.readByte();
  switch (status) {
    case 0:
      return false;
    case 1:
      return true;
    default:
      throw new Error(`Invalid option status byte: ${status}`);
  }
}

/**
 * Read an optional value.
 * Returns null for none, the value for some.
 * @template T
 * @param {import('./types.js').ByteReader} reader
 * @param {function(import('./types.js').ByteReader): Promise<T>} decodeValue - Function to decode the value if present
 * @returns {Promise<T | null>}
 */
export async function readOption(reader, decodeValue) {
  const hasValue = await readOptionStatus(reader);
  if (!hasValue) {
    return null;
  }
  return decodeValue(reader);
}

/**
 * Write an optional value.
 * @template T
 * @param {T | null | undefined} value - null/undefined for none
 * @param {import('./types.js').ByteWriter} writer
 * @param {function(T, import('./types.js').ByteWriter): Promise<void>} encodeValue - Function to encode the value if present
 * @returns {Promise<void>}
 */
export async function writeOption(value, writer, encodeValue) {
  if (value === null || value === undefined) {
    await writer.writeByte(0);
    return;
  }
  await writer.writeByte(1);
  await encodeValue(value, writer);
}
