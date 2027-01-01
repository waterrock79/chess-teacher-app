#!/bin/sh
# 코치 엔진(akimbo 1.0.0, MIT)을 public/coach/akimbo.wasm 으로 빌드한다. 필요한 것: rustc, wasm32-unknown-unknown
cd "$(dirname "$0")" || exit 1
"${RUSTC:-rustc}" --edition 2021 --crate-type cdylib --crate-name akimbo \
  --target wasm32-unknown-unknown -C opt-level=3 -C panic=abort -C codegen-units=1 -C strip=symbols \
  -C target-feature=+simd128 -C link-arg=-zstack-size=8388608 src/lib.rs -o ../public/coach/akimbo.wasm
