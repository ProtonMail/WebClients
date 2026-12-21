import { dolbyChannelOrder, supportedDolbyChannelMask } from './channelLayout';

// Keep this in sync with MAX_PACKET_SIZE in decoder.c.
export const MAX_AUDIO_PACKET_SIZE = 64 * 1024;
const maxSamplesPerFrame = 2048; // DTS Core can carry up to 2048 samples.

type DecodedAudio = { channelData: Float32Array[]; channelMask: number; sampleRate: number };

export type FfmpegDecoder = {
    decode(data: ArrayLike<number>): DecodedAudio | undefined;
    free(): void;
};

interface DecoderExports extends WebAssembly.Exports {
    memory: WebAssembly.Memory;
    _initialize(): void;
    decoder_create(dts: number): number;
    decoder_destroy(decoder: number): void;
    decoder_input(decoder: number): number;
    decoder_submit(decoder: number, length: number): number;
    decoder_receive(decoder: number): number;
    decoder_channels(decoder: number): number;
    decoder_channel_mask(decoder: number): number;
    decoder_sample_rate(decoder: number): number;
    decoder_plane(decoder: number, channel: number): number;
}

export function createFfmpegDecoderFactory(loadWasm: () => Promise<ArrayBuffer>) {
    let runtime: Promise<DecoderExports> | undefined;
    return async (input: 'dolby' | 'dts' = 'dolby'): Promise<FfmpegDecoder> => {
        runtime ??= loadWasm().then(instantiateDecoder);
        const wasm = await runtime;
        const decoder = wasm.decoder_create(input === 'dts' ? 1 : 0);
        if (!decoder) {
            throw new Error('FFmpeg decoder allocation failed');
        }
        return {
            decode: (data) => decodePacket(wasm, decoder, data),
            free: () => wasm.decoder_destroy(decoder),
        };
    };
}

async function instantiateDecoder(bytes: ArrayBuffer): Promise<DecoderExports> {
    // Standalone Emscripten modules import WASI libc calls. Give FFmpeg a clock
    // and an empty environment. No file descriptors are available in this player.
    const badFileDescriptor = () => 8;
    let memory: WebAssembly.Memory;
    const { instance } = await WebAssembly.instantiate(bytes, {
        wasi_snapshot_preview1: {
            fd_close: badFileDescriptor,
            fd_read: badFileDescriptor,
            fd_write: badFileDescriptor,
            fd_fdstat_get: badFileDescriptor,
            fd_seek: badFileDescriptor,
            environ_sizes_get(count: number, size: number) {
                const view = new DataView(memory.buffer);
                view.setUint32(count, 0, true);
                view.setUint32(size, 0, true);
                return 0;
            },
            environ_get: () => 0,
            clock_time_get(clock: number, _precision: bigint, offset: number) {
                const elapsedMs = clock === 0 ? Date.now() : performance.now();
                new DataView(memory.buffer).setBigUint64(offset, BigInt(Math.round(elapsedMs * 1e6)), true);
                return 0;
            },
        },
    });
    const exports = instance.exports as DecoderExports;
    memory = exports.memory;
    exports._initialize();
    return exports;
}

function decodePacket(wasm: DecoderExports, decoder: number, data: ArrayLike<number>): DecodedAudio | undefined {
    if (!data.length || data.length > MAX_AUDIO_PACKET_SIZE) {
        throw new Error('Invalid audio packet length');
    }
    new Uint8Array(wasm.memory.buffer, wasm.decoder_input(decoder), data.length).set(data);
    if (wasm.decoder_submit(decoder, data.length) < 0) {
        return;
    }

    const frames: Float32Array[][] = [];
    let totalSamples = 0;
    let sampleRate = 0;
    let channels = 0;
    let channelMask = 0;
    for (;;) {
        const samples = wasm.decoder_receive(decoder);
        if (samples <= 0) {
            break;
        }
        const rate = wasm.decoder_sample_rate(decoder);
        const count = wasm.decoder_channels(decoder);
        const mask = wasm.decoder_channel_mask(decoder);
        if (
            ![32000, 44100, 48000].includes(rate) ||
            ![1, 2, 6, 8].includes(count) ||
            (mask & ~supportedDolbyChannelMask) !== 0 ||
            dolbyChannelOrder.filter((position) => mask & position).length !== count ||
            samples > maxSamplesPerFrame ||
            totalSamples + samples > rate ||
            (totalSamples && (rate !== sampleRate || mask !== channelMask))
        ) {
            throw new Error('Unsupported audio layout');
        }
        sampleRate = rate;
        channels = count;
        channelMask = mask;
        totalSamples += samples;
        frames.push(
            Array.from({ length: channels }, (_, channel) => {
                const offset = wasm.decoder_plane(decoder, channel);
                if (!offset) {
                    throw new Error('Missing audio plane');
                }
                return new Float32Array(wasm.memory.buffer, offset, samples).slice();
            })
        );
    }

    if (!frames.length) {
        return;
    }
    if (frames.length === 1) {
        return { channelData: frames[0], channelMask, sampleRate };
    }
    const channelData = Array.from({ length: channels }, (_, channel) => {
        const combined = new Float32Array(totalSamples);
        let offset = 0;
        for (const frame of frames) {
            combined.set(frame[channel], offset);
            offset += frame[channel].length;
        }
        return combined;
    });
    return { channelData, channelMask, sampleRate };
}
