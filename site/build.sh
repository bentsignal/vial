#!/usr/bin/env bash
# Builds the room (Blood) as WebAssembly into public/, which then is the whole site.
#
#   bash site/build.sh && (cd site && vercel deploy --prod)
#
# Needs blood and LLVM's linker for WebAssembly: BLOOD_WASM_LD=path/to/wasm-ld. Rust brings one,
# rust-lld, which is it when its file is called wasm-ld.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/room"
blood check --all-errors
blood build room -o ../public/room.wasm --release --emit cdylib --target wasm32-unknown-unknown
