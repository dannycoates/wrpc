/**
 * @fileoverview Main entry point for @wrpc/nats.
 * Exports the NATS transport client and utilities.
 */

export { Client } from './client.js';
export { StreamReader, indexPath, subscribePath } from './reader.js';
export { ParamWriter, ResultWriter } from './writer.js';
