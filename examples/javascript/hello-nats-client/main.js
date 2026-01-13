/**
 * wRPC Hello Client Example
 *
 * This example demonstrates calling a WIT interface from JavaScript
 * using wRPC over NATS.
 *
 * Usage:
 *   1. Start NATS server: nats-server
 *   2. Start a hello server (Go, Rust, or JS)
 *   3. Run this client: node main.js [prefix]
 *
 * The prefix argument specifies which server to call:
 *   - 'go' for Go server
 *   - 'rust' for Rust server
 *   - 'js' for JavaScript server (default)
 */

import { connect } from 'nats';

// Import wRPC runtime
import { ByteBuffer, readString } from '../../../js/wrpc/index.js';
import { Client } from '../../../js/wrpc-nats/index.js';

// WIT interface: wrpc-examples:hello/handler
const INSTANCE = 'wrpc-examples:hello/handler';

/**
 * Call the hello function on a remote server.
 * @param {Client} client
 * @returns {Promise<string>}
 */
async function hello(client) {
  // Build payload (empty for hello())
  const buf = new ByteBuffer();

  // Invoke the function
  const [w, r] = await client.invoke(INSTANCE, 'hello', buf.bytes(), []);

  try {
    // Read result (string)
    const result = await readString(r);
    return result;
  } finally {
    await r.close();
    await w.close();
  }
}

async function main() {
  // Get server prefix from command line (default: 'js')
  const prefix = process.argv[2] || 'js';

  // Connect to NATS
  const nc = await connect({ servers: 'localhost:4222' });
  console.log('Connected to NATS');

  // Create wRPC client
  const client = new Client(nc, { prefix });
  console.log(`Calling ${INSTANCE} on '${prefix}' server...`);

  try {
    // Call hello()
    const result = await hello(client);
    console.log(`Result: ${result}`);
  } catch (err) {
    console.error('Error calling hello:', err);
  }

  // Cleanup
  await nc.drain();
}

main().catch(err => {
  console.error('Fatal error:', err);
  process.exit(1);
});
