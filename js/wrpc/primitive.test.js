/**
 * @fileoverview Unit tests for primitive type encoding/decoding.
 */

import { test, describe } from 'node:test';
import assert from 'node:assert';
import {
  readBool, writeBool,
  readU8, writeU8,
  readU16, writeU16,
  readU32, writeU32,
  readU64, writeU64,
  readS8, writeS8,
  readS16, writeS16,
  readS32, writeS32,
  readS64, writeS64,
  readF32, writeF32,
  readF64, writeF64,
  readChar, writeChar,
  readString, writeString,
} from './primitive.js';
import { ByteBuffer, ByteArrayReader } from './buffer.js';

/**
 * Helper to round-trip a value through encode/decode.
 */
async function roundTrip(writeFunc, readFunc, value) {
  const buf = new ByteBuffer();
  await writeFunc(value, buf);
  const reader = new ByteArrayReader(buf.bytes());
  return readFunc(reader);
}

describe('Boolean', () => {
  test('true', async () => {
    const result = await roundTrip(writeBool, readBool, true);
    assert.strictEqual(result, true);
  });

  test('false', async () => {
    const result = await roundTrip(writeBool, readBool, false);
    assert.strictEqual(result, false);
  });
});

describe('Unsigned integers', () => {
  test('u8 round-trip', async () => {
    for (const value of [0, 1, 127, 255]) {
      const result = await roundTrip(writeU8, readU8, value);
      assert.strictEqual(result, value);
    }
  });

  test('u16 round-trip', async () => {
    for (const value of [0, 1, 255, 256, 65535]) {
      const result = await roundTrip(writeU16, readU16, value);
      assert.strictEqual(result, value);
    }
  });

  test('u32 round-trip', async () => {
    for (const value of [0, 1, 65535, 65536, 0xffffffff]) {
      const result = await roundTrip(writeU32, readU32, value);
      assert.strictEqual(result, value);
    }
  });

  test('u64 round-trip', async () => {
    for (const value of [0n, 1n, 0xffffffffn, 0x100000000n, 0xffffffffffffffffn]) {
      const result = await roundTrip(writeU64, readU64, value);
      assert.strictEqual(result, value);
    }
  });
});

describe('Signed integers', () => {
  test('s8 round-trip', async () => {
    for (const value of [0, 1, -1, 127, -128]) {
      const result = await roundTrip(writeS8, readS8, value);
      assert.strictEqual(result, value);
    }
  });

  test('s16 round-trip', async () => {
    for (const value of [0, 1, -1, 32767, -32768]) {
      const result = await roundTrip(writeS16, readS16, value);
      assert.strictEqual(result, value);
    }
  });

  test('s32 round-trip', async () => {
    for (const value of [0, 1, -1, 0x7fffffff, -0x80000000]) {
      const result = await roundTrip(writeS32, readS32, value);
      assert.strictEqual(result, value);
    }
  });

  test('s64 round-trip', async () => {
    for (const value of [0n, 1n, -1n, 0x7fffffffffffffffn, -0x8000000000000000n]) {
      const result = await roundTrip(writeS64, readS64, value);
      assert.strictEqual(result, value);
    }
  });
});

describe('Floating point', () => {
  test('f32 round-trip', async () => {
    for (const value of [0.0, 1.0, -1.0, 3.14159, Number.MAX_VALUE / 1e300]) {
      const result = await roundTrip(writeF32, readF32, value);
      // f32 has less precision, so check approximate equality
      assert.ok(Math.abs(result - value) < 0.0001 || Math.abs(result - value) / Math.abs(value) < 0.0001);
    }
  });

  test('f32 special values', async () => {
    const posInf = await roundTrip(writeF32, readF32, Infinity);
    assert.strictEqual(posInf, Infinity);

    const negInf = await roundTrip(writeF32, readF32, -Infinity);
    assert.strictEqual(negInf, -Infinity);

    const nan = await roundTrip(writeF32, readF32, NaN);
    assert.ok(Number.isNaN(nan));
  });

  test('f64 round-trip', async () => {
    for (const value of [0.0, 1.0, -1.0, Math.PI, Number.MAX_VALUE, Number.MIN_VALUE]) {
      const result = await roundTrip(writeF64, readF64, value);
      assert.strictEqual(result, value);
    }
  });

  test('f64 special values', async () => {
    const posInf = await roundTrip(writeF64, readF64, Infinity);
    assert.strictEqual(posInf, Infinity);

    const negInf = await roundTrip(writeF64, readF64, -Infinity);
    assert.strictEqual(negInf, -Infinity);

    const nan = await roundTrip(writeF64, readF64, NaN);
    assert.ok(Number.isNaN(nan));
  });
});

describe('Char', () => {
  test('ASCII', async () => {
    const result = await roundTrip(writeChar, readChar, 'A');
    assert.strictEqual(result, 'A');
  });

  test('Unicode BMP', async () => {
    const result = await roundTrip(writeChar, readChar, '\u00e9'); // é
    assert.strictEqual(result, '\u00e9');
  });

  test('Unicode supplementary', async () => {
    const result = await roundTrip(writeChar, readChar, '\u{1F600}'); // emoji
    assert.strictEqual(result, '\u{1F600}');
  });
});

describe('String', () => {
  test('empty string', async () => {
    const result = await roundTrip(writeString, readString, '');
    assert.strictEqual(result, '');
  });

  test('ASCII string', async () => {
    const result = await roundTrip(writeString, readString, 'hello');
    assert.strictEqual(result, 'hello');
  });

  test('Unicode string', async () => {
    const result = await roundTrip(writeString, readString, 'hello \u{1F600} world');
    assert.strictEqual(result, 'hello \u{1F600} world');
  });

  test('long string', async () => {
    const long = 'x'.repeat(10000);
    const result = await roundTrip(writeString, readString, long);
    assert.strictEqual(result, long);
  });

  test('Unicode edge cases', async () => {
    // Test various Unicode categories
    const testStrings = [
      '\u0000', // null
      '\u007f', // DEL
      '\u0080', // first non-ASCII
      '\u07ff', // last 2-byte UTF-8
      '\u0800', // first 3-byte UTF-8
      '\uffff', // last BMP
      '\u{10000}', // first supplementary
      '\u{10ffff}', // last valid codepoint
    ];
    for (const s of testStrings) {
      const result = await roundTrip(writeString, readString, s);
      assert.strictEqual(result, s);
    }
  });
});
