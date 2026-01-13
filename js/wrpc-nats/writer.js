/**
 * @fileoverview Writer implementations for NATS transport.
 * Follows the pattern from go/nats/client.go paramWriter and resultWriter.
 */

import { indexPath } from './reader.js';

/**
 * ParamWriter writes parameters to NATS subjects.
 * Used by the client side to send invocation parameters.
 */
export class ParamWriter {
  /** @type {import('nats').NatsConnection} */
  #nc;

  /** @type {function(): Promise<{tx: string, buf: Uint8Array}>} */
  #init;

  /** @type {{tx: string, buf: Uint8Array} | null} */
  #initState;

  /** @type {string} */
  #path;

  /** @type {boolean} */
  #closed;

  /**
   * Create a new ParamWriter.
   * @param {import('nats').NatsConnection} nc - NATS connection
   * @param {function(): Promise<{tx: string, buf: Uint8Array}>} init - Lazy initializer for handshake
   * @param {string} [path=''] - Current path for indexed writes
   */
  constructor(nc, init, path = '') {
    this.#nc = nc;
    this.#init = init;
    this.#initState = null;
    this.#path = path;
    this.#closed = false;
  }

  /**
   * Ensure initialization (handshake) has been performed.
   * @returns {Promise<{tx: string, buf: Uint8Array}>}
   */
  async #ensureInit() {
    if (!this.#initState) {
      this.#initState = await this.#init();
    }
    return this.#initState;
  }

  /**
   * Write bytes to the NATS subject.
   * @param {Uint8Array} data - Data to write
   * @returns {Promise<number>} Number of bytes written
   */
  async write(data) {
    if (this.#closed) {
      throw new Error('Writer is closed');
    }

    const init = await this.#ensureInit();
    let tx = init.tx;
    if (this.#path !== '') {
      tx = `${tx}.${this.#path}`;
    }

    // Combine initial buffer with new data for root path
    let buf = data;
    if (this.#path === '' && init.buf.length > 0) {
      const combined = new Uint8Array(init.buf.length + data.length);
      combined.set(init.buf);
      combined.set(data, init.buf.length);
      buf = combined;
      init.buf = new Uint8Array(0); // Clear initial buffer after use
    }

    // Chunk data based on max payload
    const maxPayload = this.#nc.info?.max_payload || 1048576;
    let written = 0;

    while (buf.length > 0) {
      const chunkSize = Math.min(maxPayload, buf.length);
      const chunk = buf.subarray(0, chunkSize);
      buf = buf.subarray(chunkSize);

      this.#nc.publish(tx, chunk);
      written += chunk.length;
    }

    return data.length;
  }

  /**
   * Write a single byte.
   * @param {number} byte - Byte to write
   * @returns {Promise<void>}
   */
  async writeByte(byte) {
    await this.write(new Uint8Array([byte]));
  }

  /**
   * Get an indexed writer for a nested path.
   * @param {...number} path - Path components
   * @returns {Promise<ParamWriter>}
   */
  async index(...path) {
    const pathStr = indexPath(this.#path, path);
    return new ParamWriter(this.#nc, this.#init, pathStr);
  }

  /**
   * Close the writer by sending an empty message.
   * @returns {Promise<void>}
   */
  async close() {
    if (this.#closed) {
      return;
    }
    this.#closed = true;

    const init = await this.#ensureInit();
    let tx = init.tx;
    if (this.#path !== '') {
      tx = `${tx}.${this.#path}`;
    }

    // Send empty message to signal end of stream
    this.#nc.publish(tx, new Uint8Array(0));
  }
}

/**
 * ResultWriter writes results to NATS subjects.
 * Used by the server side to send invocation results.
 */
export class ResultWriter {
  /** @type {import('nats').NatsConnection} */
  #nc;

  /** @type {string} */
  #tx;

  /** @type {boolean} */
  #closed;

  /**
   * Create a new ResultWriter.
   * @param {import('nats').NatsConnection} nc - NATS connection
   * @param {string} tx - Subject to publish to
   */
  constructor(nc, tx) {
    this.#nc = nc;
    this.#tx = tx;
    this.#closed = false;
  }

  /**
   * Write bytes to the NATS subject.
   * @param {Uint8Array} data - Data to write
   * @returns {Promise<number>} Number of bytes written
   */
  async write(data) {
    if (this.#closed) {
      throw new Error('Writer is closed');
    }

    const maxPayload = this.#nc.info?.max_payload || 1048576;
    let buf = data;

    while (buf.length > 0) {
      const chunkSize = Math.min(maxPayload, buf.length);
      const chunk = buf.subarray(0, chunkSize);
      buf = buf.subarray(chunkSize);

      this.#nc.publish(this.#tx, chunk);
    }

    return data.length;
  }

  /**
   * Write a single byte.
   * @param {number} byte - Byte to write
   * @returns {Promise<void>}
   */
  async writeByte(byte) {
    await this.write(new Uint8Array([byte]));
  }

  /**
   * Get an indexed writer for a nested path.
   * @param {...number} path - Path components
   * @returns {Promise<ResultWriter>}
   */
  async index(...path) {
    const pathStr = indexPath(this.#tx, path);
    return new ResultWriter(this.#nc, pathStr);
  }

  /**
   * Close the writer by sending an empty message.
   * @returns {Promise<void>}
   */
  async close() {
    if (this.#closed) {
      return;
    }
    this.#closed = true;

    // Send empty message to signal end of stream
    this.#nc.publish(this.#tx, new Uint8Array(0));
  }
}
