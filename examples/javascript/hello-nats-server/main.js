/**
 * wRPC Hello Server Example
 *
 * This example demonstrates implementing a WIT interface in JavaScript
 * using wRPC over NATS.
 *
 * Usage:
 *   1. Start NATS server: nats-server
 *   2. Run this server: node main.js
 *   3. Run the client (Go, Rust, or JS)
 */

import { connect } from 'nats';

// Import wRPC runtime (these would be from npm packages)
// For now, import from the local js/ directory
import { ByteBuffer, writeString } from '../../../js/wrpc/index.js';
import { Client } from '../../../js/wrpc-nats/index.js';

// WIT interface: wrpc-examples:hello/handler
const INSTANCE = 'wrpc-examples:hello/handler';

/**
 * Handler implementation for the hello interface.
 */
const handler = {
  /**
   * Implementation of hello() -> string
   * @returns {Promise<string>}
   */
  async hello() {
    console.log('hello() called');
    return 'Hello from JavaScript!';
  }
};

/**
 * Serve the handler interface.
 * @param {Client} client
 * @param {Object} handler
 * @returns {Promise<function(): Promise<void>>}
 */
async function serveHandler(client, handler) {
  // Serve the 'hello' function
  const stop = await client.serve(INSTANCE, 'hello', async (w, r) => {
    try {
      // No parameters to read for hello()

      // Call handler
      const result = await handler.hello();

      // Write result (string)
      const buf = new ByteBuffer();
      await writeString(result, buf);
      await w.write(buf.bytes());
    } catch (err) {
      console.error('Error in hello handler:', err);
    } finally {
      await r.close();
      await w.close();
    }
  }, []);

  return stop;
}

async function main() {
  // Connect to NATS
  const nc = await connect({ servers: 'localhost:4222' });
  console.log('Connected to NATS');

  // Create wRPC client with prefix to match other examples
  const client = new Client(nc, { prefix: 'js' });

  // Serve the handler interface
  const stop = await serveHandler(client, handler);
  console.log(`Serving ${INSTANCE} on NATS...`);

  // Handle shutdown
  process.on('SIGINT', async () => {
    console.log('\nShutting down...');
    await stop();
    await nc.drain();
    process.exit(0);
  });

  // Keep running
  console.log('Press Ctrl+C to stop');
}

main().catch(err => {
  console.error('Fatal error:', err);
  process.exit(1);
});
