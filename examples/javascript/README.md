# JavaScript wRPC Examples

This directory contains JavaScript examples demonstrating how to use wRPC with NATS transport.

## Prerequisites

- Node.js 18+
- NATS server running locally (`nats-server`)

## Setup

```bash
# From the repository root
cd examples/javascript

# Install dependencies
npm install
```

## Running the Examples

### 1. Start NATS Server

```bash
nats-server
```

### 2. Run the JavaScript Server

```bash
npm run server
# or
node hello-nats-server/main.js
```

### 3. Run the JavaScript Client

```bash
# Call the JavaScript server
npm run client
# or
node hello-nats-client/main.js js

# Call a Go server (if running)
node hello-nats-client/main.js go

# Call a Rust server (if running)
node hello-nats-client/main.js rust
```

## Interoperability

These examples are interoperable with the Go and Rust examples:

- **Go server** (`examples/go/hello-server`): Use prefix `go`
- **Rust server** (`examples/rust/hello-nats-server`): Use prefix `rust`
- **JS server** (`examples/javascript/hello-nats-server`): Use prefix `js`

## WIT Interface

The examples implement the `wrpc-examples:hello/handler` interface:

```wit
package wrpc-examples:hello;

interface handler {
    hello: func() -> string;
}

world client {
    import handler;
}

world server {
    export handler;
}
```

## Architecture

```
                  NATS
                   |
    +--------+    |    +--------+
    | Client | <--+--> | Server |
    +--------+    |    +--------+
                  |
    JS/Go/Rust    |    JS/Go/Rust
```

The wRPC protocol ensures that clients and servers written in different languages can communicate seamlessly.
