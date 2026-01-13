/**
 * @fileoverview Stream encoding/decoding for wRPC.
 *
 * Streams are async iterables that can be either:
 * - Ready (status byte = 1): The entire list is available inline
 * - Pending (status byte = 0): Values arrive asynchronously over an indexed channel
 *
 * For pending streams, each chunk has a u32 length prefix followed by that many elements.
 * A chunk with length 0 signals EOF.
 */

import { decodeU32, encodeU32 } from './encoding.js';
import { readList, writeList } from './list.js';

/**
 * Stream status values.
 */
export const StreamStatus = {
  PENDING: 0,
  READY: 1,
};

/**
 * Read stream status byte.
 * @param {import('./types.js').ByteReader} reader
 * @returns {Promise<boolean>} true if ready, false if pending
 */
export async function readStreamStatus(reader) {
  const status = await reader.readByte();
  switch (status) {
    case StreamStatus.PENDING:
      return false;
    case StreamStatus.READY:
      return true;
    default:
      throw new Error(`Invalid stream status byte: ${status}`);
  }
}

/**
 * A Receiver wraps an async value source, similar to Go's Receiver interface.
 * @template T
 * @typedef {Object} Receiver
 * @property {function(): Promise<{value: T, done: boolean}>} receive - Get next value
 * @property {function(): Promise<void>} close - Close the receiver
 */

/**
 * Create a receiver that yields a single ready value.
 * @template T
 * @param {T} value
 * @returns {Receiver<T>}
 */
export function createReadyReceiver(value) {
  let consumed = false;
  return {
    async receive() {
      if (consumed) {
        return { value: undefined, done: true };
      }
      consumed = true;
      return { value, done: false };
    },
    async close() {},
  };
}

/**
 * Create a receiver that decodes values from an indexed reader.
 * @template T
 * @param {import('./types.js').IndexReadCloser} reader
 * @param {function(import('./types.js').IndexReader): Promise<T>} decode
 * @returns {Receiver<T>}
 */
export function createDecodeReceiver(reader, decode) {
  return {
    async receive() {
      try {
        const value = await decode(reader);
        return { value, done: false };
      } catch (err) {
        if (err.message === 'EOF' || err.name === 'EOF') {
          return { value: undefined, done: true };
        }
        throw err;
      }
    },
    async close() {
      await reader.close();
    },
  };
}

/**
 * Read a stream of typed values.
 * Returns an async iterable that yields arrays of values (chunks).
 *
 * @template T
 * @param {import('./types.js').IndexReader} reader
 * @param {function(import('./types.js').IndexReader): Promise<T>} decode - Decoder for individual elements
 * @param {number[]} path - Index path for pending stream subscription
 * @returns {Promise<AsyncIterable<T[]>>}
 */
export async function readStream(reader, decode, path = []) {
  const ready = await readStreamStatus(reader);

  if (ready) {
    // Ready stream: read the entire list inline
    const values = await readList(reader, decode);
    return (async function* () {
      yield values;
    })();
  }

  // Pending stream: get indexed reader and yield chunks
  const indexedReader = await reader.index(...path);

  return (async function* () {
    try {
      while (true) {
        // Read chunk length
        const chunkLen = await decodeU32(indexedReader);
        if (chunkLen === 0) {
          // EOF marker
          break;
        }

        // Read chunk elements
        const chunk = new Array(chunkLen);
        for (let i = 0; i < chunkLen; i++) {
          chunk[i] = await decode(indexedReader);
        }
        yield chunk;
      }
    } finally {
      await indexedReader.close();
    }
  })();
}

/**
 * Read a stream of typed values as a flat async iterable.
 * Yields individual values instead of chunks.
 *
 * @template T
 * @param {import('./types.js').IndexReader} reader
 * @param {function(import('./types.js').IndexReader): Promise<T>} decode
 * @param {number[]} path
 * @returns {Promise<AsyncIterable<T>>}
 */
export async function readStreamFlat(reader, decode, path = []) {
  const chunks = await readStream(reader, decode, path);
  return (async function* () {
    for await (const chunk of chunks) {
      for (const value of chunk) {
        yield value;
      }
    }
  })();
}

/**
 * Read a byte stream.
 * Returns a readable stream of Uint8Array chunks.
 *
 * @param {import('./types.js').IndexReader} reader
 * @param {number[]} path - Index path for pending stream subscription
 * @returns {Promise<ReadableStream<Uint8Array>>}
 */
export async function readByteStream(reader, path = []) {
  const ready = await readStreamStatus(reader);

  if (ready) {
    // Ready: read byte list inline
    const length = await decodeU32(reader);
    const bytes = new Uint8Array(length);
    if (length > 0) {
      let read = 0;
      while (read < length) {
        const n = await reader.read(bytes.subarray(read));
        if (n === 0) throw new Error('EOF reading byte stream');
        read += n;
      }
    }

    // Return a stream that yields the bytes once
    return new ReadableStream({
      start(controller) {
        controller.enqueue(bytes);
        controller.close();
      },
    });
  }

  // Pending: create a stream that reads chunks from indexed reader
  const indexedReader = await reader.index(...path);

  return new ReadableStream({
    async pull(controller) {
      try {
        // Read chunk length
        const chunkLen = await decodeU32(indexedReader);
        if (chunkLen === 0) {
          // EOF
          controller.close();
          await indexedReader.close();
          return;
        }

        // Read chunk bytes
        const chunk = new Uint8Array(chunkLen);
        let read = 0;
        while (read < chunkLen) {
          const n = await indexedReader.read(chunk.subarray(read));
          if (n === 0) throw new Error('EOF reading byte stream chunk');
          read += n;
        }
        controller.enqueue(chunk);
      } catch (err) {
        controller.error(err);
        await indexedReader.close();
      }
    },
    async cancel() {
      await indexedReader.close();
    },
  });
}

/**
 * Write a stream of values as pending (async).
 *
 * @template T
 * @param {AsyncIterable<T[]>} chunks - Async iterable of value chunks
 * @param {import('./types.js').IndexWriter} writer
 * @param {function(T, import('./types.js').ByteWriter): Promise<void>} encode
 * @param {number[]} path
 * @returns {Promise<void>}
 */
export async function writeStream(chunks, writer, encode, path = []) {
  // Write pending status
  await writer.writeByte(StreamStatus.PENDING);

  const indexedWriter = await writer.index(...path);
  try {
    for await (const chunk of chunks) {
      // Write chunk length
      const lenBytes = encodeU32(chunk.length);
      await indexedWriter.write(lenBytes);

      // Write chunk elements
      for (const value of chunk) {
        await encode(value, indexedWriter);
      }
    }

    // Write EOF marker (length 0)
    await indexedWriter.write(encodeU32(0));
  } finally {
    await indexedWriter.close();
  }
}

/**
 * Write a ready stream (all values inline).
 *
 * @template T
 * @param {T[]} values
 * @param {import('./types.js').ByteWriter} writer
 * @param {function(T, import('./types.js').ByteWriter): Promise<void>} encode
 * @returns {Promise<void>}
 */
export async function writeStreamReady(values, writer, encode) {
  // Write ready status
  await writer.writeByte(StreamStatus.READY);
  // Write as list
  await writeList(values, writer, encode);
}

/**
 * Write a byte stream as pending.
 *
 * @param {ReadableStream<Uint8Array>|AsyncIterable<Uint8Array>} source
 * @param {import('./types.js').IndexWriter} writer
 * @param {number[]} path
 * @returns {Promise<void>}
 */
export async function writeByteStream(source, writer, path = []) {
  // Write pending status
  await writer.writeByte(StreamStatus.PENDING);

  const indexedWriter = await writer.index(...path);
  try {
    // Handle both ReadableStream and AsyncIterable
    const iterable =
      source[Symbol.asyncIterator]
        ? source
        : source.getReader
          ? readableStreamToAsyncIterable(source)
          : source;

    for await (const chunk of iterable) {
      // Write chunk length
      const lenBytes = encodeU32(chunk.length);
      await indexedWriter.write(lenBytes);

      // Write chunk bytes
      await indexedWriter.write(chunk);
    }

    // Write EOF marker
    await indexedWriter.write(encodeU32(0));
  } finally {
    await indexedWriter.close();
  }
}

/**
 * Convert a ReadableStream to an AsyncIterable.
 * @param {ReadableStream<Uint8Array>} stream
 * @returns {AsyncIterable<Uint8Array>}
 */
async function* readableStreamToAsyncIterable(stream) {
  const reader = stream.getReader();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      yield value;
    }
  } finally {
    reader.releaseLock();
  }
}

/**
 * Collect all values from an async stream iterable into an array.
 * @template T
 * @param {AsyncIterable<T[]>} stream
 * @returns {Promise<T[]>}
 */
export async function collectStream(stream) {
  const result = [];
  for await (const chunk of stream) {
    result.push(...chunk);
  }
  return result;
}

/**
 * Collect all bytes from a byte stream into a single Uint8Array.
 * @param {ReadableStream<Uint8Array>} stream
 * @returns {Promise<Uint8Array>}
 */
export async function collectByteStream(stream) {
  const chunks = [];
  let totalLength = 0;

  for await (const chunk of readableStreamToAsyncIterable(stream)) {
    chunks.push(chunk);
    totalLength += chunk.length;
  }

  const result = new Uint8Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.length;
  }
  return result;
}
