# Proton Stream FFmpeg decoder

`proton-stream-ffmpeg.wasm` is built from [FFmpeg 8.1.4](https://ffmpeg.org/releases/ffmpeg-8.1.4.tar.xz) at revision `b591b1fc0f69af869a2462963b96ef8aeeb456b6`. The build enables the E-AC-3 decoder, which also handles AC-3. The binary has no media demuxers, encoders, FFmpeg utilities, threads or network support. MediaBunny still demuxes the container and encodes the converted audio. The Drive host transfers the decoder through the sandbox asset channel.

## Rebuild

Activate [Emscripten SDK 4.0.14](https://github.com/emscripten-core/emsdk/tree/4.0.14) and run the following from the repository root.

```sh
bash packages/drive/modules/videoPreview/ffmpeg/build.sh
```

The script checks the compiler revision and the archive SHA-256. It records the complete FFmpeg configuration and compiles the local `decoder.c` interface into the binary. To reuse a verified download, pass its path as the first argument. Set `FFMPEG_WASM_OUTPUT` to an absolute path to write the candidate binary separately and compare its SHA-256 with the checked-in file.

Two local builds produced SHA-256 `6b37fdfcf4ebdc55e74970560c8574d4efe3c0637591cb54f8f353e55474b2d5`.

The source archive was verified using the [FFmpeg release signing key](https://ffmpeg.org/download.html#releases) with fingerprint `FCF986EA15E6E293A5644F10B4322F04D67658D8`. FFmpeg is distributed under [LGPL-2.1-or-later](COPYING.LGPLv2.1) in this configuration. The linked archive, this directory's bridge and the build script identify the corresponding source and build configuration.

Run `pnpm --filter @proton/drive test:browser:stream` after changing the build. The suite exercises Dolby conversion, multiple frames in a packet, seeks and track switching in Chromium, Firefox and WebKit. Compare the size of a new binary and verify it only downloads for previews that request Dolby conversion before publishing.
