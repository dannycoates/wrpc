/**
 * @fileoverview ByteBuffer - a growable buffer for building wRPC payloads.
 * Implements the ByteWriter interface for use with encoding functions.
 */

/**
 * A growable byte buffer that implements the ByteWriter interface.
 * Used for building encoded payloads before sending.
 */
export class ByteBuffer {
  /** @type {Uint8Array} */
  #data;
  /** @type {number} */
  #length;

  /**
   * Create a new ByteBuffer.
   * @param {number} [initialCapacity=256] - Initial buffer capacity
   */
  constructor(initialCapacity = 256) {
    this.#data = new Uint8Array(initialCapacity);
    this.#length = 0;
  }

  /**
   * Ensure the buffer has capacity for at least `needed` more bytes.
   * @param {number} needed
   */
  #ensureCapacity(needed) {
    const required = this.#length + needed;
    if (required <= this.#data.length) {
      return;
    }
    // Grow by doubling, or to required size if larger
    let newCapacity = this.#data.length * 2;
    while (newCapacity < required) {
      newCapacity *= 2;
    }
    const newData = new Uint8Array(newCapacity);
    newData.set(this.#data.subarray(0, this.#length));
    this.#data = newData;
  }

  /**
   * Write bytes to the buffer.
   * @param {Uint8Array} data - Bytes to write
   * @returns {Promise<number>} Number of bytes written
   */
  async write(data) {
    this.#ensureCapacity(data.length);
    this.#data.set(data, this.#length);
    this.#length += data.length;
    return data.length;
  }

  /**
   * Write bytes to the buffer (synchronous version).
   * @param {Uint8Array} data - Bytes to write
   * @returns {number} Number of bytes written
   */
  writeSync(data) {
    this.#ensureCapacity(data.length);
    this.#data.set(data, this.#length);
    this.#length += data.length;
    return data.length;
  }

  /**
   * Write a single byte to the buffer.
   * @param {number} byte - Byte to write (0-255)
   * @returns {Promise<void>}
   */
  async writeByte(byte) {
    this.#ensureCapacity(1);
    this.#data[this.#length++] = byte;
  }

  /**
   * Write a single byte to the buffer (synchronous version).
   * @param {number} byte - Byte to write (0-255)
   */
  writeByteSync(byte) {
    this.#ensureCapacity(1);
    this.#data[this.#length++] = byte;
  }

  /**
   * Get the buffer contents as a Uint8Array.
   * @returns {Uint8Array} Copy of the buffer contents
   */
  bytes() {
    return this.#data.slice(0, this.#length);
  }

  /**
   * Get the current length of data in the buffer.
   * @returns {number}
   */
  get length() {
    return this.#length;
  }

  /**
   * Reset the buffer to empty (retains capacity).
   */
  reset() {
    this.#length = 0;
  }
}

/**
 * A ByteReader that wraps a Uint8Array for reading.
 * Implements the ByteReader interface.
 */
export class ByteArrayReader {
  /** @type {Uint8Array} */
  #data;
  /** @type {number} */
  #offset;

  /**
   * Create a new ByteArrayReader.
   * @param {Uint8Array} data - Data to read from
   */
  constructor(data) {
    this.#data = data;
    this.#offset = 0;
  }

  /**
   * Read bytes into a buffer.
   * @param {Uint8Array} buffer - Buffer to read into
   * @returns {Promise<number>} Number of bytes read
   */
  async read(buffer) {
    const remaining = this.#data.length - this.#offset;
    if (remaining === 0) {
      throw new Error('EOF');
    }
    const toRead = Math.min(buffer.length, remaining);
    buffer.set(this.#data.subarray(this.#offset, this.#offset + toRead));
    this.#offset += toRead;
    return toRead;
  }

  /**
   * Read a single byte.
   * @returns {Promise<number>} The byte read
   * @throws {Error} On EOF
   */
  async readByte() {
    if (this.#offset >= this.#data.length) {
      throw new Error('EOF');
    }
    return this.#data[this.#offset++];
  }

  /**
   * Read exactly `n` bytes.
   * @param {number} n - Number of bytes to read
   * @returns {Promise<Uint8Array>} The bytes read
   * @throws {Error} If not enough bytes available
   */
  async readExact(n) {
    if (this.#offset + n > this.#data.length) {
      throw new Error(`EOF: wanted ${n} bytes, only ${this.#data.length - this.#offset} available`);
    }
    const result = this.#data.slice(this.#offset, this.#offset + n);
    this.#offset += n;
    return result;
  }

  /**
   * Get remaining bytes without consuming them.
   * @returns {number}
   */
  get remaining() {
    return this.#data.length - this.#offset;
  }
}
