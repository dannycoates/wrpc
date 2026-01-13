/**
 * @fileoverview Unit tests for LEB128 encoding/decoding.
 */

import { test, describe } from 'node:test';
import assert from 'node:assert';
import {
  encodeU32,
  encodeU64,
  encodeS32,
  encodeS64,
  decodeU16,
  decodeU32,
  decodeU64,
  decodeS32,
  decodeS64,
} from './encoding.js';
import { ByteArrayReader } from './buffer.js';

/**
 * Helper to create a reader from encoded bytes.
 * @param {Uint8Array} bytes
 * @returns {ByteArrayReader}
 */
function readerFrom(bytes) {
  return new ByteArrayReader(bytes);
}

describe('LEB128 unsigned encoding', () => {
  test('encodeU32 - zero', () => {
    const result = encodeU32(0);
    assert.deepStrictEqual(result, new Uint8Array([0]));
  });

  test('encodeU32 - small values', () => {
    assert.deepStrictEqual(encodeU32(1), new Uint8Array([1]));
    assert.deepStrictEqual(encodeU32(127), new Uint8Array([127]));
  });

  test('encodeU32 - two byte values', () => {
    assert.deepStrictEqual(encodeU32(128), new Uint8Array([0x80, 0x01]));
    assert.deepStrictEqual(encodeU32(255), new Uint8Array([0xff, 0x01]));
    assert.deepStrictEqual(encodeU32(16383), new Uint8Array([0xff, 0x7f]));
  });

  test('encodeU32 - max value', () => {
    const max = 0xffffffff;
    const result = encodeU32(max);
    assert.deepStrictEqual(result, new Uint8Array([0xff, 0xff, 0xff, 0xff, 0x0f]));
  });

  test('encodeU64 - zero', () => {
    const result = encodeU64(0n);
    assert.deepStrictEqual(result, new Uint8Array([0]));
  });

  test('encodeU64 - max u32 value', () => {
    const result = encodeU64(0xffffffffn);
    assert.deepStrictEqual(result, new Uint8Array([0xff, 0xff, 0xff, 0xff, 0x0f]));
  });

  test('encodeU64 - large value', () => {
    const result = encodeU64(0x123456789an);
    // 0x123456789a = 78187493530
    assert.ok(result.length > 1);
  });
});

describe('LEB128 unsigned decoding', () => {
  test('decodeU16 - zero', async () => {
    const reader = readerFrom(new Uint8Array([0]));
    const result = await decodeU16(reader);
    assert.strictEqual(result, 0);
  });

  test('decodeU16 - max value', async () => {
    const reader = readerFrom(new Uint8Array([0xff, 0xff, 0x03]));
    const result = await decodeU16(reader);
    assert.strictEqual(result, 65535);
  });

  test('decodeU32 - zero', async () => {
    const reader = readerFrom(new Uint8Array([0]));
    const result = await decodeU32(reader);
    assert.strictEqual(result, 0);
  });

  test('decodeU32 - small values', async () => {
    assert.strictEqual(await decodeU32(readerFrom(new Uint8Array([1]))), 1);
    assert.strictEqual(await decodeU32(readerFrom(new Uint8Array([127]))), 127);
  });

  test('decodeU32 - two byte values', async () => {
    assert.strictEqual(await decodeU32(readerFrom(new Uint8Array([0x80, 0x01]))), 128);
    assert.strictEqual(await decodeU32(readerFrom(new Uint8Array([0xff, 0x01]))), 255);
  });

  test('decodeU32 - max value', async () => {
    const reader = readerFrom(new Uint8Array([0xff, 0xff, 0xff, 0xff, 0x0f]));
    const result = await decodeU32(reader);
    assert.strictEqual(result, 0xffffffff);
  });

  test('decodeU64 - zero', async () => {
    const reader = readerFrom(new Uint8Array([0]));
    const result = await decodeU64(reader);
    assert.strictEqual(result, 0n);
  });

  test('decodeU64 - large value', async () => {
    // Encode and decode round-trip
    const original = 0x123456789abcdefn;
    const encoded = encodeU64(original);
    const decoded = await decodeU64(readerFrom(encoded));
    assert.strictEqual(decoded, original);
  });
});

describe('LEB128 signed encoding', () => {
  test('encodeS32 - zero', () => {
    const result = encodeS32(0);
    assert.deepStrictEqual(result, new Uint8Array([0]));
  });

  test('encodeS32 - positive values', () => {
    assert.deepStrictEqual(encodeS32(1), new Uint8Array([1]));
    assert.deepStrictEqual(encodeS32(63), new Uint8Array([63]));
    assert.deepStrictEqual(encodeS32(64), new Uint8Array([0xc0, 0x00]));
  });

  test('encodeS32 - negative values', () => {
    assert.deepStrictEqual(encodeS32(-1), new Uint8Array([0x7f]));
    assert.deepStrictEqual(encodeS32(-64), new Uint8Array([0x40]));
    assert.deepStrictEqual(encodeS32(-65), new Uint8Array([0xbf, 0x7f]));
  });

  test('encodeS64 - zero', () => {
    const result = encodeS64(0n);
    assert.deepStrictEqual(result, new Uint8Array([0]));
  });

  test('encodeS64 - negative bigint', () => {
    const result = encodeS64(-1n);
    assert.deepStrictEqual(result, new Uint8Array([0x7f]));
  });
});

describe('LEB128 signed decoding', () => {
  test('decodeS32 - zero', async () => {
    const reader = readerFrom(new Uint8Array([0]));
    const result = await decodeS32(reader);
    assert.strictEqual(result, 0);
  });

  test('decodeS32 - positive', async () => {
    assert.strictEqual(await decodeS32(readerFrom(new Uint8Array([1]))), 1);
    assert.strictEqual(await decodeS32(readerFrom(new Uint8Array([63]))), 63);
  });

  test('decodeS32 - negative', async () => {
    assert.strictEqual(await decodeS32(readerFrom(new Uint8Array([0x7f]))), -1);
    assert.strictEqual(await decodeS32(readerFrom(new Uint8Array([0x40]))), -64);
  });

  test('decodeS64 - round-trip', async () => {
    const values = [0n, 1n, -1n, 127n, -128n, 0x7fffffffffffffffn, -0x8000000000000000n];
    for (const original of values) {
      const encoded = encodeS64(original);
      const decoded = await decodeS64(readerFrom(encoded));
      assert.strictEqual(decoded, original, `Round-trip failed for ${original}`);
    }
  });
});

describe('LEB128 round-trip tests', () => {
  test('u32 round-trip', async () => {
    const values = [0, 1, 127, 128, 255, 256, 16383, 16384, 0x7fffffff, 0xffffffff];
    for (const original of values) {
      const encoded = encodeU32(original);
      const decoded = await decodeU32(readerFrom(encoded));
      assert.strictEqual(decoded, original, `Round-trip failed for ${original}`);
    }
  });

  test('u64 round-trip', async () => {
    const values = [0n, 1n, 127n, 128n, 0xffffffffn, 0x100000000n, 0xffffffffffffffffn];
    for (const original of values) {
      const encoded = encodeU64(original);
      const decoded = await decodeU64(readerFrom(encoded));
      assert.strictEqual(decoded, original, `Round-trip failed for ${original}`);
    }
  });

  test('s32 round-trip', async () => {
    const values = [0, 1, -1, 63, -64, 64, -65, 0x7fffffff, -0x80000000];
    for (const original of values) {
      const encoded = encodeS32(original);
      const decoded = await decodeS32(readerFrom(encoded));
      assert.strictEqual(decoded, original, `Round-trip failed for ${original}`);
    }
  });
});
