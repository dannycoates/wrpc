/**
 * @fileoverview Tuple encoding/decoding for wRPC.
 *
 * In JavaScript, tuples are represented as arrays. The read/write functions
 * take decoder/encoder functions for each element position.
 */

/**
 * Read a 2-element tuple from a reader.
 * @template T0, T1
 * @param {import('./types.js').IndexReader} reader
 * @param {function(import('./types.js').IndexReader): Promise<T0>} f0
 * @param {function(import('./types.js').IndexReader): Promise<T1>} f1
 * @returns {Promise<[T0, T1]>}
 */
export async function readTuple2(reader, f0, f1) {
  const v0 = await f0(reader);
  const v1 = await f1(reader);
  return [v0, v1];
}

/**
 * Write a 2-element tuple to a writer.
 * @template T0, T1
 * @param {[T0, T1]} tuple
 * @param {import('./types.js').ByteWriter} writer
 * @param {function(T0, import('./types.js').ByteWriter): Promise<void>} f0
 * @param {function(T1, import('./types.js').ByteWriter): Promise<void>} f1
 * @returns {Promise<void>}
 */
export async function writeTuple2(tuple, writer, f0, f1) {
  await f0(tuple[0], writer);
  await f1(tuple[1], writer);
}

/**
 * Read a 3-element tuple from a reader.
 * @template T0, T1, T2
 * @param {import('./types.js').IndexReader} reader
 * @param {function(import('./types.js').IndexReader): Promise<T0>} f0
 * @param {function(import('./types.js').IndexReader): Promise<T1>} f1
 * @param {function(import('./types.js').IndexReader): Promise<T2>} f2
 * @returns {Promise<[T0, T1, T2]>}
 */
export async function readTuple3(reader, f0, f1, f2) {
  const v0 = await f0(reader);
  const v1 = await f1(reader);
  const v2 = await f2(reader);
  return [v0, v1, v2];
}

/**
 * Write a 3-element tuple to a writer.
 * @template T0, T1, T2
 * @param {[T0, T1, T2]} tuple
 * @param {import('./types.js').ByteWriter} writer
 * @param {function(T0, import('./types.js').ByteWriter): Promise<void>} f0
 * @param {function(T1, import('./types.js').ByteWriter): Promise<void>} f1
 * @param {function(T2, import('./types.js').ByteWriter): Promise<void>} f2
 * @returns {Promise<void>}
 */
export async function writeTuple3(tuple, writer, f0, f1, f2) {
  await f0(tuple[0], writer);
  await f1(tuple[1], writer);
  await f2(tuple[2], writer);
}

/**
 * Read a 4-element tuple from a reader.
 * @template T0, T1, T2, T3
 * @param {import('./types.js').IndexReader} reader
 * @param {function(import('./types.js').IndexReader): Promise<T0>} f0
 * @param {function(import('./types.js').IndexReader): Promise<T1>} f1
 * @param {function(import('./types.js').IndexReader): Promise<T2>} f2
 * @param {function(import('./types.js').IndexReader): Promise<T3>} f3
 * @returns {Promise<[T0, T1, T2, T3]>}
 */
export async function readTuple4(reader, f0, f1, f2, f3) {
  const v0 = await f0(reader);
  const v1 = await f1(reader);
  const v2 = await f2(reader);
  const v3 = await f3(reader);
  return [v0, v1, v2, v3];
}

/**
 * Write a 4-element tuple to a writer.
 * @template T0, T1, T2, T3
 * @param {[T0, T1, T2, T3]} tuple
 * @param {import('./types.js').ByteWriter} writer
 * @param {function(T0, import('./types.js').ByteWriter): Promise<void>} f0
 * @param {function(T1, import('./types.js').ByteWriter): Promise<void>} f1
 * @param {function(T2, import('./types.js').ByteWriter): Promise<void>} f2
 * @param {function(T3, import('./types.js').ByteWriter): Promise<void>} f3
 * @returns {Promise<void>}
 */
export async function writeTuple4(tuple, writer, f0, f1, f2, f3) {
  await f0(tuple[0], writer);
  await f1(tuple[1], writer);
  await f2(tuple[2], writer);
  await f3(tuple[3], writer);
}

/**
 * Read a 5-element tuple from a reader.
 * @template T0, T1, T2, T3, T4
 * @param {import('./types.js').IndexReader} reader
 * @param {function(import('./types.js').IndexReader): Promise<T0>} f0
 * @param {function(import('./types.js').IndexReader): Promise<T1>} f1
 * @param {function(import('./types.js').IndexReader): Promise<T2>} f2
 * @param {function(import('./types.js').IndexReader): Promise<T3>} f3
 * @param {function(import('./types.js').IndexReader): Promise<T4>} f4
 * @returns {Promise<[T0, T1, T2, T3, T4]>}
 */
export async function readTuple5(reader, f0, f1, f2, f3, f4) {
  const v0 = await f0(reader);
  const v1 = await f1(reader);
  const v2 = await f2(reader);
  const v3 = await f3(reader);
  const v4 = await f4(reader);
  return [v0, v1, v2, v3, v4];
}

/**
 * Write a 5-element tuple to a writer.
 * @template T0, T1, T2, T3, T4
 * @param {[T0, T1, T2, T3, T4]} tuple
 * @param {import('./types.js').ByteWriter} writer
 * @param {function(T0, import('./types.js').ByteWriter): Promise<void>} f0
 * @param {function(T1, import('./types.js').ByteWriter): Promise<void>} f1
 * @param {function(T2, import('./types.js').ByteWriter): Promise<void>} f2
 * @param {function(T3, import('./types.js').ByteWriter): Promise<void>} f3
 * @param {function(T4, import('./types.js').ByteWriter): Promise<void>} f4
 * @returns {Promise<void>}
 */
export async function writeTuple5(tuple, writer, f0, f1, f2, f3, f4) {
  await f0(tuple[0], writer);
  await f1(tuple[1], writer);
  await f2(tuple[2], writer);
  await f3(tuple[3], writer);
  await f4(tuple[4], writer);
}

/**
 * Read an N-element tuple from a reader.
 * This is a generic function for tuples of any size.
 * @template T
 * @param {import('./types.js').IndexReader} reader
 * @param {Array<function(import('./types.js').IndexReader): Promise<any>>} decoders - Array of decoder functions
 * @returns {Promise<T[]>}
 */
export async function readTuple(reader, decoders) {
  const result = new Array(decoders.length);
  for (let i = 0; i < decoders.length; i++) {
    result[i] = await decoders[i](reader);
  }
  return result;
}

/**
 * Write an N-element tuple to a writer.
 * This is a generic function for tuples of any size.
 * @template T
 * @param {T[]} tuple
 * @param {import('./types.js').ByteWriter} writer
 * @param {Array<function(any, import('./types.js').ByteWriter): Promise<void>>} encoders - Array of encoder functions
 * @returns {Promise<void>}
 */
export async function writeTuple(tuple, writer, encoders) {
  for (let i = 0; i < encoders.length; i++) {
    await encoders[i](tuple[i], writer);
  }
}
