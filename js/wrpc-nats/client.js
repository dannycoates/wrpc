/**
 * @fileoverview NATS Client - implements Invoker and Server interfaces for wRPC.
 * Follows the pattern from go/nats/client.go.
 */

import { createInbox } from 'nats';
import { StreamReader, subscribePath } from './reader.js';
import { ParamWriter, ResultWriter } from './writer.js';

/**
 * Protocol version for wRPC over NATS.
 */
const PROTOCOL = 'wrpc.0.0.1';

/**
 * Build the invocation subject for a function call.
 * @param {string} prefix - Optional prefix
 * @param {string} instance - WIT instance name
 * @param {string} name - Function name
 * @returns {string}
 */
function invocationSubject(prefix, instance, name) {
  let subject = `${PROTOCOL}.${instance}.${name}`;
  if (prefix) {
    subject = `${prefix}.${subject}`;
  }
  return subject;
}

/**
 * Build the parameter subject.
 * @param {string} rx - Base subject
 * @returns {string}
 */
function paramSubject(rx) {
  return `${rx}.params`;
}

/**
 * Build the result subject.
 * @param {string} rx - Base subject
 * @returns {string}
 */
function resultSubject(rx) {
  return `${rx}.results`;
}

/**
 * @typedef {Object} ClientOptions
 * @property {string} [prefix] - Optional subject prefix
 * @property {string} [group] - Optional queue group for load balancing
 */

/**
 * NATS Client for wRPC - implements both Invoker and Server interfaces.
 *
 * @example
 * ```javascript
 * import { connect } from 'nats';
 * import { Client } from '@wrpc/nats';
 *
 * const nc = await connect({ servers: 'localhost:4222' });
 * const client = new Client(nc);
 *
 * // Invoke a remote function
 * const [writer, reader] = await client.invoke('my:interface', 'my-func', payload, []);
 *
 * // Serve a function
 * const stop = await client.serve('my:interface', 'my-func', async (writer, reader) => {
 *   // Handle invocation
 * }, []);
 * ```
 */
export class Client {
  /** @type {import('nats').NatsConnection} */
  #conn;

  /** @type {string} */
  #prefix;

  /** @type {string | undefined} */
  #group;

  /**
   * Create a new NATS wRPC client.
   * @param {import('nats').NatsConnection} conn - NATS connection
   * @param {ClientOptions} [options] - Client options
   */
  constructor(conn, options = {}) {
    this.#conn = conn;
    this.#prefix = options.prefix || '';
    this.#group = options.group;
  }

  /**
   * Invoke a remote function.
   *
   * @param {string} instance - WIT instance name (e.g., "wasi:http/handler@0.2.0")
   * @param {string} name - Function name
   * @param {Uint8Array} payload - Initial encoded payload
   * @param {(number|null)[][]} paths - Async result paths to subscribe on
   * @returns {Promise<[import('./writer.js').ParamWriter, import('./reader.js').StreamReader]>}
   */
  async invoke(instance, name, payload, paths) {
    const rx = createInbox();

    // Subscribe on result subject
    const resultRx = resultSubject(rx);
    const resultSub = this.#conn.subscribe(resultRx);

    // Subscribe on nested result paths
    /** @type {Map<string, import('nats').Subscription>} */
    const nestedSubs = new Map();
    for (const path of paths) {
      const s = subscribePath(resultRx, path);
      const sub = this.#conn.subscribe(s);
      nestedSubs.set(subscribePath('', path), sub);
    }

    // Set up handshake subscription
    const handshakeSub = this.#conn.subscribe(rx, { max: 1 });

    // Publish invocation with initial payload
    const subject = invocationSubject(this.#prefix, instance, name);

    // Calculate how much of payload fits in first message
    const maxPayload = this.#conn.info?.max_payload || 1048576;
    // Reserve space for subject and headers
    const headerSize = subject.length + rx.length + 100;
    const availablePayload = Math.max(0, maxPayload - headerSize);
    const initialChunk = payload.subarray(0, availablePayload);
    const remainingPayload = payload.subarray(availablePayload);

    this.#conn.publish(subject, initialChunk, { reply: rx });

    // Wait for handshake response
    let handshakeMsg;
    for await (const msg of handshakeSub) {
      handshakeMsg = msg;
      break;
    }

    if (!handshakeMsg || !handshakeMsg.reply) {
      throw new Error('Peer did not specify a reply subject');
    }

    const tx = paramSubject(handshakeMsg.reply);

    // Create lazy initializer that returns the tx and remaining payload
    let initResolved = false;
    const initState = { tx, buf: remainingPayload };
    const init = async () => {
      if (!initResolved) {
        initResolved = true;
      }
      return initState;
    };

    return [
      new ParamWriter(this.#conn, init),
      new StreamReader(resultSub, nestedSubs),
    ];
  }

  /**
   * Serve a function for remote invocation.
   *
   * @param {string} instance - WIT instance name
   * @param {string} name - Function name
   * @param {function(import('./writer.js').ResultWriter, import('./reader.js').StreamReader): Promise<void>} handler - Handler function
   * @param {(number|null)[][]} paths - Async parameter paths to subscribe on
   * @returns {Promise<function(): Promise<void>>} Stop function
   */
  async serve(instance, name, handler, paths) {
    const subject = invocationSubject(this.#prefix, instance, name);

    /** @type {import('nats').SubscriptionOptions} */
    const subOpts = {};
    if (this.#group) {
      subOpts.queue = this.#group;
    }

    const sub = this.#conn.subscribe(subject, subOpts);

    // Start handling messages asynchronously
    (async () => {
      for await (const msg of sub) {
        this.#handleMessage(msg, handler, paths).catch(err => {
          console.error('Error handling invocation:', err);
        });
      }
    })();

    // Return stop function
    return async () => {
      sub.unsubscribe();
    };
  }

  /**
   * Handle an incoming invocation message.
   * @param {import('nats').Msg} msg
   * @param {function(import('./writer.js').ResultWriter, import('./reader.js').StreamReader): Promise<void>} handler
   * @param {(number|null)[][]} paths
   */
  async #handleMessage(msg, handler, paths) {
    if (!msg.reply) {
      console.warn('Peer did not specify a reply subject');
      return;
    }

    const rx = createInbox();

    // Subscribe on parameter subject
    const paramRx = paramSubject(rx);
    const paramSub = this.#conn.subscribe(paramRx);

    // Subscribe on nested parameter paths
    /** @type {Map<string, import('nats').Subscription>} */
    const nestedSubs = new Map();
    for (const path of paths) {
      const s = subscribePath(paramRx, path);
      const sub = this.#conn.subscribe(s);
      nestedSubs.set(subscribePath('', path), sub);
    }

    // Send handshake response
    this.#conn.publish(msg.reply, new Uint8Array(0), { reply: rx });

    // Create reader with initial data from invocation message
    const reader = new StreamReader(paramSub, nestedSubs, '', msg.data);

    // Create writer for results
    const writer = new ResultWriter(this.#conn, resultSubject(msg.reply));

    // Call handler
    try {
      await handler(writer, reader);
    } finally {
      await reader.close();
      await writer.close();
    }
  }
}
