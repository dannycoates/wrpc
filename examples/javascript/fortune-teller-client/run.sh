#!/usr/bin/env bash
#
# Fortune Teller Example - Run script
#
# This script:
#   1. Generates JavaScript bindings from the WIT interface
#   2. Starts a NATS server (if not already running)
#   3. Runs the server and client
#
# Usage:
#   ./run.sh              # Run everything
#   ./run.sh generate     # Only generate bindings
#   ./run.sh server       # Only run server
#   ./run.sh client       # Only run client
#   ./run.sh nats-start   # Only start NATS
#   ./run.sh nats-stop    # Stop NATS server
#   ./run.sh clean        # Clean generated files

set -euo pipefail

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Directories
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
WRPC_ROOT="$(cd "$SCRIPT_DIR/../../.." && pwd)"
CLIENT_DIR="$SCRIPT_DIR"
SERVER_DIR="$SCRIPT_DIR/../fortune-teller-server"
WIT_DIR="$WRPC_ROOT/examples/wit/fortune-teller"

# Configuration
NATS_CONTAINER_NAME="wrpc-nats"
NATS_PORT="${NATS_PORT:-4222}"
NATS_URL="nats://localhost:$NATS_PORT"

log_info() {
    echo -e "${BLUE}[INFO]${NC} $1"
}

log_success() {
    echo -e "${GREEN}[OK]${NC} $1"
}

log_warn() {
    echo -e "${YELLOW}[WARN]${NC} $1"
}

log_error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

# Detect container runtime (podman or docker)
detect_container_runtime() {
    if command -v podman &> /dev/null; then
        echo "podman"
    elif command -v docker &> /dev/null; then
        echo "docker"
    else
        echo ""
    fi
}

CONTAINER_RUNTIME=$(detect_container_runtime)

# Check if NATS is running (either as container or port is open)
nats_is_running() {
    # Check if port is in use (most reliable method)
    if nc -z localhost "$NATS_PORT" 2>/dev/null; then
        return 0
    fi

    # Check for nats-server process
    if pgrep -x nats-server > /dev/null 2>&1; then
        return 0
    fi

    # Check for our container specifically
    if [[ -n "$CONTAINER_RUNTIME" ]]; then
        if $CONTAINER_RUNTIME ps --filter "name=$NATS_CONTAINER_NAME" --format "{{.Names}}" 2>/dev/null | grep -q "$NATS_CONTAINER_NAME"; then
            return 0
        fi
    fi

    return 1
}

# Start NATS server
nats_start() {
    if nats_is_running; then
        log_info "NATS server is already running"
        return 0
    fi

    if [[ -z "$CONTAINER_RUNTIME" ]]; then
        log_error "No container runtime (podman/docker) found. Please install one or start NATS manually."
        log_info "You can install NATS server directly: https://docs.nats.io/running-a-nats-service/introduction/installation"
        return 1
    fi

    log_info "Starting NATS server using $CONTAINER_RUNTIME..."
    $CONTAINER_RUNTIME run -d --rm \
        --name "$NATS_CONTAINER_NAME" \
        -p "$NATS_PORT:4222" \
        nats:latest > /dev/null

    # Wait for NATS to be ready
    local retries=10
    while ! nc -z localhost "$NATS_PORT" 2>/dev/null; do
        retries=$((retries - 1))
        if [[ $retries -le 0 ]]; then
            log_error "NATS server failed to start"
            return 1
        fi
        sleep 0.5
    done

    log_success "NATS server started on port $NATS_PORT"
}

# Stop NATS server
nats_stop() {
    if [[ -z "$CONTAINER_RUNTIME" ]]; then
        log_warn "No container runtime found. If NATS is running as a process, stop it manually."
        return 0
    fi

    if nats_is_running; then
        log_info "Stopping NATS server..."
        $CONTAINER_RUNTIME stop "$NATS_CONTAINER_NAME" > /dev/null 2>&1 || true
        log_success "NATS server stopped"
    else
        log_info "NATS server is not running"
    fi
}

# Generate bindings
generate_bindings() {
    log_info "Generating JavaScript bindings..."

    local bindgen="$WRPC_ROOT/target/release/wit-bindgen-wrpc"

    # Check if bindgen exists, if not try to build it
    if [[ ! -x "$bindgen" ]]; then
        log_warn "wit-bindgen-wrpc not found, attempting to build..."
        (cd "$WRPC_ROOT" && cargo build --release --bin wit-bindgen-wrpc)
    fi

    # Generate client bindings
    log_info "Generating client bindings..."
    "$bindgen" js \
        --out-dir "$CLIENT_DIR/bindings" \
        --world fortune-client \
        "$WIT_DIR"

    # Generate server bindings
    log_info "Generating server bindings..."
    "$bindgen" js \
        --out-dir "$SERVER_DIR/bindings" \
        --world fortune-server \
        "$WIT_DIR"

    log_success "Bindings generated successfully"
}

# Install dependencies
install_deps() {
    log_info "Installing dependencies..."

    (cd "$CLIENT_DIR" && npm install --silent)
    (cd "$SERVER_DIR" && npm install --silent)

    log_success "Dependencies installed"
}

# Run the server
run_server() {
    log_info "Starting Fortune Teller server..."
    export NATS_URL
    exec node "$SERVER_DIR/main.js"
}

# Run the client
run_client() {
    log_info "Running Fortune Teller client..."
    export NATS_URL
    node "$CLIENT_DIR/main.js"
}

# Run full demo (server in background, then client)
run_demo() {
    # Ensure NATS is running
    nats_start

    # Install dependencies if needed
    if [[ ! -d "$CLIENT_DIR/node_modules" ]] || [[ ! -d "$SERVER_DIR/node_modules" ]]; then
        install_deps
    fi

    # Start server in background
    log_info "Starting server in background..."
    export NATS_URL
    node "$SERVER_DIR/main.js" &
    SERVER_PID=$!

    # Give server time to start
    sleep 1

    # Check if server started successfully
    if ! kill -0 $SERVER_PID 2>/dev/null; then
        log_error "Server failed to start"
        return 1
    fi

    log_success "Server started (PID: $SERVER_PID)"

    # Run client
    echo ""
    node "$CLIENT_DIR/main.js"
    local client_status=$?

    # Cleanup
    log_info "Stopping server..."
    kill $SERVER_PID 2>/dev/null || true
    wait $SERVER_PID 2>/dev/null || true

    return $client_status
}

# Clean generated files
clean() {
    log_info "Cleaning generated files..."

    rm -rf "$CLIENT_DIR/bindings"
    rm -rf "$SERVER_DIR/bindings"
    rm -rf "$CLIENT_DIR/node_modules"
    rm -rf "$SERVER_DIR/node_modules"

    log_success "Cleaned"
}

# Show usage
usage() {
    cat << EOF
Fortune Teller Example - wRPC JavaScript Demo

Usage: $(basename "$0") [command]

Commands:
  (none)        Run the full demo (generate, start NATS, run server & client)
  generate      Generate JavaScript bindings from WIT
  server        Run the server only
  client        Run the client only
  nats-start    Start NATS server (container)
  nats-stop     Stop NATS server
  clean         Remove generated files and node_modules
  help          Show this help message

Environment variables:
  NATS_PORT     NATS server port (default: 4222)
  NATS_URL      Full NATS URL (default: nats://localhost:4222)

Examples:
  ./run.sh                    # Run complete demo
  ./run.sh generate           # Regenerate bindings after WIT changes
  NATS_PORT=4223 ./run.sh     # Use custom NATS port
EOF
}

# Main
main() {
    local cmd="${1:-}"

    case "$cmd" in
        generate)
            generate_bindings
            ;;
        server)
            nats_start
            install_deps
            run_server
            ;;
        client)
            run_client
            ;;
        nats-start)
            nats_start
            ;;
        nats-stop)
            nats_stop
            ;;
        clean)
            clean
            ;;
        help|--help|-h)
            usage
            ;;
        "")
            generate_bindings
            install_deps
            run_demo
            ;;
        *)
            log_error "Unknown command: $cmd"
            usage
            exit 1
            ;;
    esac
}

main "$@"
