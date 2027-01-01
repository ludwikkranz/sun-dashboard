#!/bin/sh
# net.c -> ../../js/stomps-simd.wasm (every recent phone) and ../../js/stomps-plain.wasm (older ones). Needs clang and wasm-ld.
cd "$(dirname "$0")"
F="--target=wasm32 -O3 -ffast-math -nostdlib -Wl,--no-entry -Wl,--strip-all -Wl,-z,stack-size=65536 net.c"
clang $F -msimd128 -o ../../js/stomps-simd.wasm && clang $F -o ../../js/stomps-plain.wasm && ls -l ../../js/*.wasm
