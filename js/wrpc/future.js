/**
 * @fileoverview Future encoding/decoding for wRPC.
 *
 * Futures represent a single async value that can be either:
 * - Ready (status byte = 1): The value is available inline
 * - Pending (status byte = 0): The value arrives asynchronously over an indexed channel
 */

/**
 * Future status values.
 */
export const FutureStatus = {
  PENDING: 0,
  READY: 1,
};

/**
 * Read future status byte.
 * @param {import('./types.js').ByteReader} reader
 * @returns {Promise<boolean>} true if ready, false if pending
 */
export async function readFutureStatus(reader) {
  const status = await reader.readByte();
  switch (status) {
    case FutureStatus.PENDING:
      return false;
    case FutureStatus.READY:
      return true;
    default:
      throw new Error(`Invalid future status byte: ${status}`);
  }
}

/**
 * A FutureReceiver wraps an async value source for futures.
 * @template T
 * @typedef {Object} FutureReceiver
 * @property {function(): Promise<T>} receive - Get the value (can only be called once)
 * @property {function(): Promise<void>} close - Close the receiver
 */

/**
 * Create a receiver for a ready (inline) future value.
 * @template T
 * @param {T} value
 * @returns {FutureReceiver<T>}
 */
export function createReadyFutureReceiver(value) {
  let consumed = false;
  return {
    async receive() {
      if (consumed) {
        throw new Error('Future already consumed');
      }
      consumed = true;
      return value;
    },
    async close() {},
  };
}

/**
 * Create a receiver that decodes a pending future value from an indexed reader.
 * @template T
 * @param {import('./types.js').IndexReadCloser} reader
 * @param {function(import('./types.js').IndexReader): Promise<T>} decode
 * @returns {FutureReceiver<T>}
 */
export function createPendingFutureReceiver(reader, decode) {
  let consumed = false;
  return {
    async receive() {
      if (consumed) {
        throw new Error('Future already consumed');
      }
      consumed = true;
      const value = await decode(reader);
      return value;
    },
    async close() {
      await reader.close();
    },
  };
}

/**
 * Read a future value.
 * Returns a FutureReceiver that can be awaited to get the value.
 *
 * @template T
 * @param {import('./types.js').IndexReader} reader
 * @param {function(import('./types.js').IndexReader): Promise<T>} decode - Decoder for the value
 * @param {number[]} path - Index path for pending future subscription (appended with 0)
 * @returns {Promise<FutureReceiver<T>>}
 */
export async function readFuture(reader, decode, path = []) {
  const ready = await readFutureStatus(reader);

  if (ready) {
    // Ready future: decode the value inline
    const value = await decode(reader);
    return createReadyFutureReceiver(value);
  }

  // Pending future: get indexed reader at path.0
  const indexedReader = await reader.index(...path, 0);
  return createPendingFutureReceiver(indexedReader, decode);
}

/**
 * Read a future and immediately await its value.
 * Convenience function when you just want the value as a Promise.
 *
 * @template T
 * @param {import('./types.js').IndexReader} reader
 * @param {function(import('./types.js').IndexReader): Promise<T>} decode
 * @param {number[]} path
 * @returns {Promise<T>}
 */
export async function readFutureValue(reader, decode, path = []) {
  const receiver = await readFuture(reader, decode, path);
  try {
    return await receiver.receive();
  } finally {
    await receiver.close();
  }
}

/**
 * Write a future as ready (value inline).
 *
 * @template T
 * @param {T} value
 * @param {import('./types.js').ByteWriter} writer
 * @param {function(T, import('./types.js').ByteWriter): Promise<void>} encode
 * @returns {Promise<void>}
 */
export async function writeFutureReady(value, writer, encode) {
  // Write ready status
  await writer.writeByte(FutureStatus.READY);
  // Write value inline
  await encode(value, writer);
}

/**
 * Write a future as pending (async).
 * The value will be written to an indexed channel.
 *
 * @template T
 * @param {Promise<T>} promise - Promise that resolves to the value
 * @param {import('./types.js').IndexWriter} writer
 * @param {function(T, import('./types.js').ByteWriter): Promise<void>} encode
 * @param {number[]} path
 * @returns {Promise<void>}
 */
export async function writeFuturePending(promise, writer, encode, path = []) {
  // Write pending status
  await writer.writeByte(FutureStatus.PENDING);

  // Get indexed writer at path.0
  const indexedWriter = await writer.index(...path, 0);
  try {
    const value = await promise;
    await encode(value, indexedWriter);
  } finally {
    await indexedWriter.close();
  }
}

/**
 * Write a future, automatically choosing ready or pending based on whether
 * the value is a Promise or not.
 *
 * @template T
 * @param {T | Promise<T>} valueOrPromise
 * @param {import('./types.js').IndexWriter} writer
 * @param {function(T, import('./types.js').ByteWriter): Promise<void>} encode
 * @param {number[]} path
 * @returns {Promise<void>}
 */
export async function writeFuture(valueOrPromise, writer, encode, path = []) {
  if (valueOrPromise instanceof Promise) {
    return writeFuturePending(valueOrPromise, writer, encode, path);
  }
  return writeFutureReady(valueOrPromise, writer, encode);
}
