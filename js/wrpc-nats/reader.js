/**
 * @fileoverview StreamReader - NATS subscription-based IndexReadCloser implementation.
 * Follows the pattern from go/nats/client.go streamReader.
 */

/**
 * Helper to build path strings from numeric path components.
 * @param {string} prefix
 * @param {number[]} path
 * @returns {string}
 */
export function indexPath(prefix, path) {
  let s = prefix;
  for (const p of path) {
    if (s !== '') {
      s = `${s}.${p}`;
    } else {
      s = `${p}`;
    }
  }
  return s;
}

/**
 * Convert a SubscribePath to a subscription string with wildcards.
 * @param {string} prefix
 * @param {(number|null)[]} path
 * @returns {string}
 */
export function subscribePath(prefix, path) {
  let s = prefix;
  for (const p of path) {
    if (s !== '') {
      s = `${s}.`;
    }
    if (p === null) {
      s = `${s}*`;
    } else {
      s = `${s}${p}`;
    }
  }
  return s;
}

/**
 * StreamReader wraps a NATS subscription to provide IndexReadCloser interface.
 * Implements buffered reading with support for indexed nested subscriptions.
 */
export class StreamReader {
  /** @type {import('nats').Subscription} */
  #subscription;

  /** @type {AsyncIterator<import('nats').Msg>} */
  #iterator;

  /** @type {Uint8Array} */
  #buffer;

  /** @type {Map<string, import('nats').Subscription>} */
  #nestedSubs;

  /** @type {string} */
  #path;

  /** @type {boolean} */
  #closed;

  /**
   * Create a new StreamReader.
   * @param {import('nats').Subscription} subscription - NATS subscription to read from
   * @param {Map<string, import('nats').Subscription>} nestedSubs - Map of path -> nested subscriptions
   * @param {string} [path=''] - Current path prefix
   * @param {Uint8Array} [initialBuffer] - Initial buffer data (from handshake message)
   */
  constructor(subscription, nestedSubs, path = '', initialBuffer = null) {
    this.#subscription = subscription;
    this.#iterator = subscription[Symbol.asyncIterator]();
    this.#buffer = initialBuffer || new Uint8Array(0);
    this.#nestedSubs = nestedSubs;
    this.#path = path;
    this.#closed = false;
  }

  /**
   * Read bytes into the provided buffer.
   * @param {Uint8Array} buffer - Buffer to read into
   * @returns {Promise<number>} Number of bytes read
   */
  async read(buffer) {
    if (this.#closed) {
      throw new Error('Reader is closed');
    }

    // Return from buffer if we have data
    if (this.#buffer.length > 0) {
      const toCopy = Math.min(buffer.length, this.#buffer.length);
      buffer.set(this.#buffer.subarray(0, toCopy));
      this.#buffer = this.#buffer.subarray(toCopy);
      return toCopy;
    }

    // Wait for next message
    const result = await this.#iterator.next();
    if (result.done) {
      throw new Error('EOF');
    }

    const msg = result.value;

    // Empty message signals end of stream
    if (msg.data.length === 0) {
      throw new Error('EOF');
    }

    const toCopy = Math.min(buffer.length, msg.data.length);
    buffer.set(msg.data.subarray(0, toCopy));

    // Buffer any remaining data
    if (msg.data.length > toCopy) {
      this.#buffer = msg.data.subarray(toCopy);
    }

    return toCopy;
  }

  /**
   * Read a single byte.
   * @returns {Promise<number>}
   */
  async readByte() {
    if (this.#closed) {
      throw new Error('Reader is closed');
    }

    // Return from buffer if we have data
    if (this.#buffer.length > 0) {
      const byte = this.#buffer[0];
      this.#buffer = this.#buffer.subarray(1);
      return byte;
    }

    // Wait for next message
    const result = await this.#iterator.next();
    if (result.done) {
      throw new Error('EOF');
    }

    const msg = result.value;

    // Empty message signals end of stream
    if (msg.data.length === 0) {
      throw new Error('EOF');
    }

    const byte = msg.data[0];

    // Buffer any remaining data
    if (msg.data.length > 1) {
      this.#buffer = msg.data.subarray(1);
    }

    return byte;
  }

  /**
   * Get an indexed reader for a nested path.
   * @param {...number} path - Path components
   * @returns {Promise<StreamReader>}
   */
  async index(...path) {
    const pathStr = indexPath(this.#path, path);
    const sub = this.#nestedSubs.get(pathStr);
    if (!sub) {
      throw new Error(`Unknown subscription path: ${pathStr}`);
    }
    // Remove from map - each path can only be indexed once
    this.#nestedSubs.delete(pathStr);
    return new StreamReader(sub, this.#nestedSubs, pathStr);
  }

  /**
   * Close the reader and unsubscribe.
   * @returns {Promise<void>}
   */
  async close() {
    if (this.#closed) {
      return;
    }
    this.#closed = true;

    // Unsubscribe from main subscription
    this.#subscription.unsubscribe();

    // Unsubscribe from any remaining nested subscriptions
    for (const sub of this.#nestedSubs.values()) {
      sub.unsubscribe();
    }
    this.#nestedSubs.clear();
  }
}
