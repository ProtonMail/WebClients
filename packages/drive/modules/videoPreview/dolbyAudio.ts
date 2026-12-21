import { AudioSample, AudioSampleSource, type EncodedPacket, QUALITY_HIGH } from 'mediabunny';

import type { AudioTranscoder } from './dolbyOutput';
import { dolbyChannel, dolbyChannelOrder } from './ffmpeg/channelLayout';
import { type FfmpegDecoder, MAX_AUDIO_PACKET_SIZE, createFfmpegDecoderFactory } from './ffmpeg/decoder';

export function createAudioTranscoder(loadWasm: () => Promise<ArrayBuffer>): AudioTranscoder {
    const createDecoder = createFfmpegDecoderFactory(loadWasm);
    return (output, input, codec, sampleRate, duration, signal) => {
        const source = new AudioSampleSource({ codec, bitrate: QUALITY_HIGH });
        output.addAudioTrack(source);
        return (packets) =>
            transcodeAudioPackets(packets, source, sampleRate, duration, signal, () => createDecoder(input));
    };
}

export function downmixToStereo(channels: Float32Array[], channelMask: number) {
    const positions = dolbyChannelOrder.filter((position) => channelMask & position);
    const planes = new Map(positions.map((position, index) => [position, channels[index]]));
    const frontLeft = planes.get(dolbyChannel.frontLeft);
    const frontRight = planes.get(dolbyChannel.frontRight);
    const center = planes.get(dolbyChannel.frontCenter);
    const backCenter = planes.get(dolbyChannel.backCenter);
    const backLeft = planes.get(dolbyChannel.backLeft);
    const backRight = planes.get(dolbyChannel.backRight);
    const leftOfCenter = planes.get(dolbyChannel.frontLeftOfCenter);
    const rightOfCenter = planes.get(dolbyChannel.frontRightOfCenter);
    const sideLeft = planes.get(dolbyChannel.sideLeft);
    const sideRight = planes.get(dolbyChannel.sideRight);
    const centerGain = frontLeft || frontRight ? Math.SQRT1_2 : 1;
    const frames = channels[0].length;
    const stereo = new Float32Array(frames * 2);
    const mix = Math.SQRT1_2;
    for (let i = 0; i < frames; i++) {
        // Mono dialogue belongs in both ears, including tracks with a separate LFE plane.
        const centerSample = (center?.[i] ?? 0) * centerGain + (backCenter?.[i] ?? 0) * mix;
        const left =
            (frontLeft?.[i] ?? 0) +
            centerSample +
            mix * ((backLeft?.[i] ?? 0) + (sideLeft?.[i] ?? 0) + (leftOfCenter?.[i] ?? 0));
        const right =
            (frontRight?.[i] ?? 0) +
            centerSample +
            mix * ((backRight?.[i] ?? 0) + (sideRight?.[i] ?? 0) + (rightOfCenter?.[i] ?? 0));
        stereo[i] = Math.max(-1, Math.min(1, left));
        stereo[i + frames] = Math.max(-1, Math.min(1, right));
    }
    return stereo;
}

export async function transcodeAudioPackets(
    packets: AsyncIterable<EncodedPacket>,
    source: AudioSampleSource,
    sampleRate: number,
    duration: number,
    signal: AbortSignal,
    createDecoder: () => Promise<FfmpegDecoder>
) {
    signal.throwIfAborted();
    const audioDecoder = await createDecoder();
    let hasSamples = false;
    let packetsWithoutSamples = 0;
    let nextTimestamp: number | undefined;
    try {
        signal.throwIfAborted();
        for await (const packet of packets) {
            signal.throwIfAborted();
            if (!packet.data.byteLength || packet.data.byteLength > MAX_AUDIO_PACKET_SIZE) {
                throw new Error('Invalid audio packet length');
            }
            const decoded = audioDecoder.decode(packet.data);
            if (!decoded) {
                if (++packetsWithoutSamples >= 8) {
                    throw new Error('Audio contained no decodable samples');
                }
                continue;
            }
            const { channelData, channelMask, sampleRate: decodedRate } = decoded;
            packetsWithoutSamples = 0;
            if (decodedRate !== sampleRate || ![1, 2, 6, 8].includes(channelData.length)) {
                throw new Error('Unsupported audio layout');
            }
            const numberOfFrames = channelData[0].length;
            const gap = nextTimestamp !== undefined ? packet.timestamp - nextTimestamp : 0;
            const roundingTolerance = 64 / sampleRate;
            // Mediabunny pads audio gaps with silence. Limit that work per packet and
            // smooth small rounding errors from Matroska's millisecond timestamps.
            if (
                !Number.isFinite(packet.timestamp) ||
                packet.timestamp < -1 ||
                packet.timestamp + numberOfFrames / sampleRate > duration + 1 ||
                numberOfFrames > sampleRate ||
                channelData.some((channel) => channel.length !== numberOfFrames) ||
                gap < -roundingTolerance ||
                gap > 1
            ) {
                throw new Error('Invalid audio timeline');
            }
            const timestamp = nextTimestamp !== undefined && gap < roundingTolerance ? nextTimestamp : packet.timestamp;
            nextTimestamp = timestamp + numberOfFrames / sampleRate;
            const sample = new AudioSample({
                data: downmixToStereo(channelData, channelMask),
                format: 'f32-planar',
                numberOfChannels: 2,
                sampleRate,
                timestamp,
            });
            try {
                await source.add(sample);
                hasSamples = true;
            } finally {
                sample.close();
            }
            signal.throwIfAborted();
        }
        signal.throwIfAborted();
        if (!hasSamples) {
            throw new Error('Audio contained no decodable samples');
        }
        source.close();
    } finally {
        audioDecoder.free();
    }
}
