/**
 * @fileoverview Result type encoding/decoding for wRPC.
 * Results are encoded with a status byte (0=ok, 1=err) followed by the value.
 */

import { ok, err, isOk } from './types.js';

// Re-export the helper functions from types.js
export { ok, err, isOk, isErr } from './types.js';

/**
 * Read the result status byte.
 * @param {import('./types.js').ByteReader} reader
 * @returns {Promise<boolean>} true if ok, false if err
 */
export async function readResultStatus(reader) {
  const status = await reader.readByte();
  switch (status) {
    case 0:
      return true; // ok
    case 1:
      return false; // err
    default:
      throw new Error(`Invalid result status byte: ${status}`);
  }
}

/**
 * Read a result value.
 * @template T, E
 * @param {import('./types.js').ByteReader} reader
 * @param {function(import('./types.js').ByteReader): Promise<T>} decodeOk - Function to decode the ok value
 * @param {function(import('./types.js').ByteReader): Promise<E>} decodeErr - Function to decode the err value
 * @returns {Promise<import('./types.js').Result<T, E>>}
 */
export async function readResult(reader, decodeOk, decodeErr) {
  const isOkResult = await readResultStatus(reader);
  if (isOkResult) {
    const value = await decodeOk(reader);
    return ok(value);
  } else {
    const error = await decodeErr(reader);
    return err(error);
  }
}

/**
 * Write a result value.
 * @template T, E
 * @param {import('./types.js').Result<T, E>} result
 * @param {import('./types.js').ByteWriter} writer
 * @param {function(T, import('./types.js').ByteWriter): Promise<void>} encodeOk - Function to encode the ok value
 * @param {function(E, import('./types.js').ByteWriter): Promise<void>} encodeErr - Function to encode the err value
 * @returns {Promise<void>}
 */
export async function writeResult(result, writer, encodeOk, encodeErr) {
  if (isOk(result)) {
    await writer.writeByte(0);
    await encodeOk(result.ok, writer);
  } else {
    await writer.writeByte(1);
    await encodeErr(result.err, writer);
  }
}

/**
 * Read a result with no ok payload (result<_, E>).
 * @template E
 * @param {import('./types.js').ByteReader} reader
 * @param {function(import('./types.js').ByteReader): Promise<E>} decodeErr
 * @returns {Promise<import('./types.js').Result<void, E>>}
 */
export async function readResultVoid(reader, decodeErr) {
  const isOkResult = await readResultStatus(reader);
  if (isOkResult) {
    return ok(undefined);
  } else {
    const error = await decodeErr(reader);
    return err(error);
  }
}

/**
 * Write a result with no ok payload (result<_, E>).
 * @template E
 * @param {import('./types.js').Result<void, E>} result
 * @param {import('./types.js').ByteWriter} writer
 * @param {function(E, import('./types.js').ByteWriter): Promise<void>} encodeErr
 * @returns {Promise<void>}
 */
export async function writeResultVoid(result, writer, encodeErr) {
  if (isOk(result)) {
    await writer.writeByte(0);
  } else {
    await writer.writeByte(1);
    await encodeErr(result.err, writer);
  }
}

/**
 * Read a result with no err payload (result<T, _>).
 * @template T
 * @param {import('./types.js').ByteReader} reader
 * @param {function(import('./types.js').ByteReader): Promise<T>} decodeOk
 * @returns {Promise<import('./types.js').Result<T, void>>}
 */
export async function readResultNoErr(reader, decodeOk) {
  const isOkResult = await readResultStatus(reader);
  if (isOkResult) {
    const value = await decodeOk(reader);
    return ok(value);
  } else {
    return err(undefined);
  }
}

/**
 * Write a result with no err payload (result<T, _>).
 * @template T
 * @param {import('./types.js').Result<T, void>} result
 * @param {import('./types.js').ByteWriter} writer
 * @param {function(T, import('./types.js').ByteWriter): Promise<void>} encodeOk
 * @returns {Promise<void>}
 */
export async function writeResultNoErr(result, writer, encodeOk) {
  if (isOk(result)) {
    await writer.writeByte(0);
    await encodeOk(result.ok, writer);
  } else {
    await writer.writeByte(1);
  }
}
