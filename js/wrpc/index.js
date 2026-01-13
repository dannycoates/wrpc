/**
 * @fileoverview Main entry point for @wrpc/core.
 * Exports all types, encoding functions, and runtime primitives.
 */

// Type definitions and helpers
export {
  ok,
  err,
  isOk,
  isErr,
  EOF,
} from './types.js';

// LEB128 encoding
export {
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

// Buffer utilities
export {
  ByteBuffer,
  ByteArrayReader,
} from './buffer.js';

// Primitive types
export {
  readBool,
  writeBool,
  readU8,
  writeU8,
  readU16,
  writeU16,
  readU32,
  writeU32,
  readU64,
  writeU64,
  readS8,
  writeS8,
  readS16,
  writeS16,
  readS32,
  writeS32,
  readS64,
  writeS64,
  readF32,
  writeF32,
  readF64,
  writeF64,
  readChar,
  writeChar,
  readString,
  writeString,
  readBytes,
  writeBytes,
} from './primitive.js';

// List type
export {
  readList,
  writeList,
  readByteList,
  writeByteList,
} from './list.js';

// Option type
export {
  readOptionStatus,
  readOption,
  writeOption,
} from './option.js';

// Result type
export {
  readResultStatus,
  readResult,
  writeResult,
  readResultVoid,
  writeResultVoid,
  readResultNoErr,
  writeResultNoErr,
} from './result.js';

// Tuple types
export {
  readTuple,
  writeTuple,
  readTuple2,
  writeTuple2,
  readTuple3,
  writeTuple3,
  readTuple4,
  writeTuple4,
  readTuple5,
  writeTuple5,
} from './tuple.js';

// Stream types
export {
  StreamStatus,
  readStreamStatus,
  readStream,
  readStreamFlat,
  readByteStream,
  writeStream,
  writeStreamReady,
  writeByteStream,
  collectStream,
  collectByteStream,
  createReadyReceiver,
  createDecodeReceiver,
} from './stream.js';

// Future types
export {
  FutureStatus,
  readFutureStatus,
  readFuture,
  readFutureValue,
  writeFuture,
  writeFutureReady,
  writeFuturePending,
  createReadyFutureReceiver,
  createPendingFutureReceiver,
} from './future.js';
