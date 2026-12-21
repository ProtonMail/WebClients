#!/usr/bin/env bash
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd)
output=${FFMPEG_WASM_OUTPUT:-"$here/proton-stream-ffmpeg.wasm"}
version=8.1.4 # FFmpeg n8.1.4, b591b1fc0f69af869a2462963b96ef8aeeb456b6
source_sha=8155bdaf6640bfcec206d543a152832d1737a225eb64edf7d9e4f912f0f04bac
compiler=96371ed7888fc78c040179f4d4faa82a6a07a116 # Emscripten SDK 4.0.14
if ! emcc --version | grep -q "4\.0\.14 ($compiler)"; then
    echo "Activate Emscripten SDK 4.0.14 before building." >&2
    exit 1
fi

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
archive="$work/ffmpeg.tar.xz"
if [ "$#" -gt 0 ]; then
    cp "$1" "$archive"
else
    curl --fail --location --silent --show-error --max-time 120 \
        "https://ffmpeg.org/releases/ffmpeg-$version.tar.xz" -o "$archive"
fi
printf '%s  %s\n' "$source_sha" "$archive" | shasum -a 256 --check
mkdir "$work/source" "$work/build"
tar -xf "$archive" --strip-components=1 -C "$work/source"
cd "$work/build"

export LC_ALL=C TZ=UTC SOURCE_DATE_EPOCH=1795996800
unset CFLAGS CPPFLAGS CXXFLAGS LDFLAGS
emconfigure "$work/source/configure" \
    --cc=emcc --ar=emar --ranlib=emranlib --nm=emnm \
    --enable-cross-compile --target-os=none --arch=wasm32 \
    --disable-all --disable-autodetect --disable-asm --disable-simd128 --disable-network \
    --disable-doc --disable-debug --disable-runtime-cpudetect \
    --disable-pthreads --disable-w32threads --disable-os2threads \
    --enable-small --enable-avcodec --enable-avutil --enable-decoder=eac3,dca \
    --extra-cflags="-Oz -ffile-prefix-map=$work=."
emmake make -j"${FFMPEG_BUILD_JOBS:-8}" libavcodec/libavcodec.a libavutil/libavutil.a

emcc "$here/decoder.c" libavcodec/libavcodec.a libavutil/libavutil.a \
    -I . -I "$work/source" -Oz --no-entry \
    -s STANDALONE_WASM=1 -s FILESYSTEM=0 -s MALLOC=emmalloc \
    -s INITIAL_MEMORY=16777216 \
    -s EXPORTED_FUNCTIONS='["_decoder_create","_decoder_destroy","_decoder_input","_decoder_submit","_decoder_receive","_decoder_channels","_decoder_channel_mask","_decoder_sample_rate","_decoder_plane"]' \
    -o "$work/proton-stream-ffmpeg.wasm"
install -m 644 "$work/proton-stream-ffmpeg.wasm" "$output"
shasum -a 256 "$output"
