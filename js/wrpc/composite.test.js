/**
 * @fileoverview Unit tests for composite type encoding/decoding.
 */

import { test, describe } from 'node:test';
import assert from 'node:assert';
import {
  readList, writeList,
  readByteList, writeByteList,
} from './list.js';
import {
  readOption, writeOption,
} from './option.js';
import {
  readResult, writeResult,
  readResultVoid, writeResultVoid,
} from './result.js';
import {
  readTuple2, writeTuple2,
  readTuple3, writeTuple3,
} from './tuple.js';
import {
  readU32, writeU32,
  readString, writeString,
  readBool, writeBool,
} from './primitive.js';
import { ByteBuffer, ByteArrayReader } from './buffer.js';
import { ok, err, isOk, isErr } from './types.js';

describe('List', () => {
  test('empty list', async () => {
    const buf = new ByteBuffer();
    await writeList([], buf, writeU32);
    const reader = new ByteArrayReader(buf.bytes());
    const result = await readList(reader, readU32);
    assert.deepStrictEqual(result, []);
  });

  test('list of u32', async () => {
    const original = [1, 2, 3, 4, 5];
    const buf = new ByteBuffer();
    await writeList(original, buf, writeU32);
    const reader = new ByteArrayReader(buf.bytes());
    const result = await readList(reader, readU32);
    assert.deepStrictEqual(result, original);
  });

  test('list of strings', async () => {
    const original = ['hello', 'world', 'test'];
    const buf = new ByteBuffer();
    await writeList(original, buf, writeString);
    const reader = new ByteArrayReader(buf.bytes());
    const result = await readList(reader, readString);
    assert.deepStrictEqual(result, original);
  });

  test('byte list', async () => {
    const original = new Uint8Array([1, 2, 3, 4, 5, 255, 0, 128]);
    const buf = new ByteBuffer();
    await writeByteList(original, buf);
    const reader = new ByteArrayReader(buf.bytes());
    const result = await readByteList(reader);
    assert.deepStrictEqual(result, original);
  });

  test('large list', async () => {
    const original = Array.from({ length: 1000 }, (_, i) => i);
    const buf = new ByteBuffer();
    await writeList(original, buf, writeU32);
    const reader = new ByteArrayReader(buf.bytes());
    const result = await readList(reader, readU32);
    assert.deepStrictEqual(result, original);
  });
});

describe('Option', () => {
  test('none', async () => {
    const buf = new ByteBuffer();
    await writeOption(null, buf, writeU32);
    const reader = new ByteArrayReader(buf.bytes());
    const result = await readOption(reader, readU32);
    assert.strictEqual(result, null);
  });

  test('some u32', async () => {
    const buf = new ByteBuffer();
    await writeOption(42, buf, writeU32);
    const reader = new ByteArrayReader(buf.bytes());
    const result = await readOption(reader, readU32);
    assert.strictEqual(result, 42);
  });

  test('some string', async () => {
    const buf = new ByteBuffer();
    await writeOption('hello', buf, writeString);
    const reader = new ByteArrayReader(buf.bytes());
    const result = await readOption(reader, readString);
    assert.strictEqual(result, 'hello');
  });

  test('some with falsy value (0)', async () => {
    const buf = new ByteBuffer();
    await writeOption(0, buf, writeU32);
    const reader = new ByteArrayReader(buf.bytes());
    const result = await readOption(reader, readU32);
    assert.strictEqual(result, 0);
  });

  test('some with falsy value (empty string)', async () => {
    const buf = new ByteBuffer();
    await writeOption('', buf, writeString);
    const reader = new ByteArrayReader(buf.bytes());
    const result = await readOption(reader, readString);
    assert.strictEqual(result, '');
  });

  test('some with falsy value (false)', async () => {
    const buf = new ByteBuffer();
    await writeOption(false, buf, writeBool);
    const reader = new ByteArrayReader(buf.bytes());
    const result = await readOption(reader, readBool);
    assert.strictEqual(result, false);
  });
});

describe('Result', () => {
  test('ok value', async () => {
    const buf = new ByteBuffer();
    await writeResult(ok(42), buf, writeU32, writeString);
    const reader = new ByteArrayReader(buf.bytes());
    const result = await readResult(reader, readU32, readString);
    assert.ok(isOk(result));
    assert.strictEqual(result.ok, 42);
  });

  test('err value', async () => {
    const buf = new ByteBuffer();
    await writeResult(err('error message'), buf, writeU32, writeString);
    const reader = new ByteArrayReader(buf.bytes());
    const result = await readResult(reader, readU32, readString);
    assert.ok(isErr(result));
    assert.strictEqual(result.err, 'error message');
  });

  test('result void ok', async () => {
    const buf = new ByteBuffer();
    await writeResultVoid(ok(undefined), buf, writeString);
    const reader = new ByteArrayReader(buf.bytes());
    const result = await readResultVoid(reader, readString);
    assert.ok(isOk(result));
  });

  test('result void err', async () => {
    const buf = new ByteBuffer();
    await writeResultVoid(err('failed'), buf, writeString);
    const reader = new ByteArrayReader(buf.bytes());
    const result = await readResultVoid(reader, readString);
    assert.ok(isErr(result));
    assert.strictEqual(result.err, 'failed');
  });
});

describe('Tuple', () => {
  test('tuple2 of (u32, string)', async () => {
    const buf = new ByteBuffer();
    await writeTuple2([42, 'hello'], buf, writeU32, writeString);
    const reader = new ByteArrayReader(buf.bytes());
    const result = await readTuple2(reader, readU32, readString);
    assert.deepStrictEqual(result, [42, 'hello']);
  });

  test('tuple3 of (u32, string, bool)', async () => {
    const buf = new ByteBuffer();
    await writeTuple3([42, 'hello', true], buf, writeU32, writeString, writeBool);
    const reader = new ByteArrayReader(buf.bytes());
    const result = await readTuple3(reader, readU32, readString, readBool);
    assert.deepStrictEqual(result, [42, 'hello', true]);
  });
});

describe('Nested types', () => {
  test('list of options', async () => {
    const original = [42, null, 100, null, 0];
    const buf = new ByteBuffer();
    await writeList(original, buf, async (v, w) => writeOption(v, w, writeU32));
    const reader = new ByteArrayReader(buf.bytes());
    const result = await readList(reader, async (r) => readOption(r, readU32));
    assert.deepStrictEqual(result, original);
  });

  test('option of list', async () => {
    const original = [1, 2, 3];
    const buf = new ByteBuffer();
    await writeOption(original, buf, async (v, w) => writeList(v, w, writeU32));
    const reader = new ByteArrayReader(buf.bytes());
    const result = await readOption(reader, async (r) => readList(r, readU32));
    assert.deepStrictEqual(result, original);
  });

  test('result with complex types', async () => {
    const original = ok([1, 2, 3]);
    const buf = new ByteBuffer();
    await writeResult(
      original,
      buf,
      async (v, w) => writeList(v, w, writeU32),
      writeString
    );
    const reader = new ByteArrayReader(buf.bytes());
    const result = await readResult(
      reader,
      async (r) => readList(r, readU32),
      readString
    );
    assert.ok(isOk(result));
    assert.deepStrictEqual(result.ok, [1, 2, 3]);
  });
});
