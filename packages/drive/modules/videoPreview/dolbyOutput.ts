import { QUALITY_HIGH, canEncodeAudio, type EncodedPacket, type Output } from 'mediabunny';

export type AudioTranscoder = (
    output: Output,
    input: 'dolby' | 'dts',
    codec: 'aac' | 'opus',
    sampleRate: number,
    duration: number,
    signal: AbortSignal
) => (packets: AsyncIterable<EncodedPacket>) => Promise<void>;

const audioOutputs = [
    { codec: 'aac', codecString: 'mp4a.40.2' },
    { codec: 'opus', codecString: 'opus' },
] as const;

export async function getTranscodeOutput(
    sampleRate: number,
    supportsCodec: (codec: 'aac' | 'opus', codecString: string) => boolean
) {
    if (![32000, 44100, 48000].includes(sampleRate)) {
        return;
    }
    for (const format of audioOutputs) {
        if (
            supportsCodec(format.codec, format.codecString) &&
            (await canEncodeAudio(format.codec, { sampleRate, numberOfChannels: 2, quality: QUALITY_HIGH }))
        ) {
            return format;
        }
    }
}
