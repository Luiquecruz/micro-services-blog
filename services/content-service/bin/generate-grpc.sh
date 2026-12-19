#!/bin/sh
# Regenerates the PHP gRPC stubs from the shared contract. Requires protoc and grpc_php_plugin.
set -eu

ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
OUTPUT="$ROOT/services/content-service/generated"

rm -rf "$OUTPUT"
mkdir -p "$OUTPUT"
protoc -I "$ROOT/proto" \
  --php_out="$OUTPUT" \
  --grpc_out="$OUTPUT" \
  --plugin=protoc-gen-grpc="$(command -v grpc_php_plugin)" \
  "$ROOT/proto/author/v1/author.proto"
