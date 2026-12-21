import type { EncodedPacket } from 'mediabunny';

const coreRates = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];

// Matroska timestamps can be quantized to milliseconds. AAC decodes a fixed number of
// samples even if successive timestamps suggest different lengths. MSE can splice
// the decoded audio on every overlap. Use the core clock, including implicit HE-AAC
// where SBR doubles both the sample count and the output rate.
export function createMatroskaAacTimeline(description: AudioDecoderConfig['description']) {
    if (!description) {
        return;
    }
    const bytes = ArrayBuffer.isView(description)
        ? new Uint8Array(description.buffer, description.byteOffset, description.byteLength)
        : new Uint8Array(description);
    if (bytes.length < 2 || bytes[0] >> 3 !== 2) {
        return;
    }
    const rate = coreRates[((bytes[0] & 7) << 1) | (bytes[1] >> 7)];
    if (!rate) {
        return;
    }
    const duration = (bytes[1] & 4 ? 960 : 1024) / rate;
    // Some 44.1 kHz muxers jitter by more than two ticks. Stay well below one AAC frame.
    const tolerance = Math.min(0.004, duration / 5);
    let next: number | undefined;
    return (packet: EncodedPacket): EncodedPacket => {
        // Leave unusual packetization and explicit trimming alone.
        if (packet.duration > 0 && Math.abs(packet.duration - duration) > tolerance) {
            next = undefined;
            return packet;
        }
        const timestamp =
            next !== undefined && Math.abs(packet.timestamp - next) <= tolerance ? next : packet.timestamp;
        next = timestamp + duration;
        return packet.clone({ timestamp, duration });
    };
}
