/**
 * @fileoverview Core type definitions for wRPC JavaScript runtime.
 * These types mirror the Go runtime interfaces from go/wrpc.go.
 */

/**
 * A subscription path used for async parameter/result paths.
 * Each element is either a concrete index (number) or a wildcard (null).
 * @typedef {(number|null)[]} SubscribePath
 */

/**
 * Interface for reading bytes with indexing support.
 * @typedef {Object} IndexReader
 * @property {function(Uint8Array): Promise<number>} read - Read bytes into buffer, returns count read
 * @property {function(): Promise<number>} readByte - Read a single byte
 * @property {function(...number): Promise<IndexReadCloser>} index - Get indexed reader for path
 */

/**
 * Interface for writing bytes with indexing support.
 * @typedef {Object} IndexWriter
 * @property {function(Uint8Array): Promise<number>} write - Write bytes, returns count written
 * @property {function(number): Promise<void>} writeByte - Write a single byte
 * @property {function(...number): Promise<IndexWriteCloser>} index - Get indexed writer for path
 */

/**
 * IndexReader with close capability.
 * @typedef {IndexReader & { close: function(): Promise<void> }} IndexReadCloser
 */

/**
 * IndexWriter with close capability.
 * @typedef {IndexWriter & { close: function(): Promise<void> }} IndexWriteCloser
 */

/**
 * Simple byte reader interface.
 * @typedef {Object} ByteReader
 * @property {function(Uint8Array): Promise<number>} read - Read bytes into buffer
 * @property {function(): Promise<number>} readByte - Read a single byte
 */

/**
 * Simple byte writer interface.
 * @typedef {Object} ByteWriter
 * @property {function(Uint8Array): Promise<number>} write - Write bytes
 * @property {function(number): Promise<void>} writeByte - Write a single byte
 */

/**
 * Handler function for serving RPC calls.
 * @callback HandleFunc
 * @param {IndexWriteCloser} writer - Writer for results
 * @param {IndexReadCloser} reader - Reader for parameters
 * @returns {Promise<void>}
 */

/**
 * Client-side transport handle for invoking remote functions.
 * @typedef {Object} Invoker
 * @property {function(string, string, Uint8Array, SubscribePath[]): Promise<[IndexWriteCloser, IndexReadCloser]>} invoke
 *   Invoke a function `name` within instance `instance`.
 *   - instance: The WIT instance name (e.g., "wasi:http/handler@0.2.0")
 *   - name: The function name
 *   - payload: Initial encoded payload
 *   - paths: Async result paths to subscribe on
 *   Returns [writer for params, reader for results]
 */

/**
 * Server-side transport handle for serving functions.
 * @typedef {Object} Server
 * @property {function(string, string, HandleFunc, SubscribePath[]): Promise<function(): Promise<void>>} serve
 *   Serve a function `name` within instance `instance`.
 *   - instance: The WIT instance name
 *   - name: The function name
 *   - handler: Handler function to process requests
 *   - paths: Async parameter paths to subscribe on
 *   Returns a stop function
 */

/**
 * Receiver for async values (futures/streams).
 * @template T
 * @typedef {Object} Receiver
 * @property {function(): Promise<T|null>} receive - Receive next value, null on completion
 * @property {function(): Promise<void>} close - Close the receiver
 */

/**
 * An owned resource handle (opaque bytes).
 * @template T
 * @typedef {Uint8Array} Own
 */

/**
 * A borrowed resource handle (opaque bytes).
 * @template T
 * @typedef {Uint8Array} Borrow
 */

/**
 * Result type for fallible operations.
 * @template T, E
 * @typedef {Object} Result
 * @property {T} [ok] - Success value (mutually exclusive with err)
 * @property {E} [err] - Error value (mutually exclusive with ok)
 */

/**
 * Create a successful Result.
 * @template T, E
 * @param {T} value
 * @returns {Result<T, E>}
 */
export function ok(value) {
  return { ok: value };
}

/**
 * Create an error Result.
 * @template T, E
 * @param {E} error
 * @returns {Result<T, E>}
 */
export function err(error) {
  return { err: error };
}

/**
 * Check if a Result is ok.
 * @template T, E
 * @param {Result<T, E>} result
 * @returns {boolean}
 */
export function isOk(result) {
  return 'ok' in result;
}

/**
 * Check if a Result is an error.
 * @template T, E
 * @param {Result<T, E>} result
 * @returns {boolean}
 */
export function isErr(result) {
  return 'err' in result;
}

/**
 * EOF error - signals end of stream.
 */
export class EOF extends Error {
  constructor() {
    super('EOF');
    this.name = 'EOF';
  }
}
