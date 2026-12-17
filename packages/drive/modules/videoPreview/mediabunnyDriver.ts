import {
    Input,
    MATROSKA,
    StreamSource,
    type AudioCodec,
    EncodedAudioPacketSource,
    EncodedPacketSink,
    EncodedVideoPacketSource,
    type InputAudioTrack,
    type InputVideoTrack,
    Mp4OutputFormat,
} from 'mediabunny';

import { createMediaOutput, openMediaSource } from './mediaOutput';
import type { VideoPlaybackDriver } from './mountPlayback';
import { createPlaybackBudget } from './playbackBudget';

declare global {
    interface Window {
        ManagedMediaSource?: typeof MediaSource;
    }
}

export function createMediabunnyDriver(
    read: (offset: number, length: number, signal: AbortSignal) => Promise<Uint8Array<ArrayBuffer>>,
    size: number,
    declaredDuration?: number
): VideoPlaybackDriver {
    const MediaSourceClass = window.MediaSource ?? window.ManagedMediaSource;
    if (!MediaSourceClass) {
        throw new Error('MediaSource unavailable');
    }
    let activeInput: Input | undefined;
    return {
        async play({ video, time, resume, signal }) {
            // A demuxer can keep scanning unindexed clusters after the writer stops.
            // Give each seek its own input so it cannot use the next request's signal.
            signal.throwIfAborted();
            const budget = createPlaybackBudget();
            const input = new Input({
                formats: [MATROSKA],
                source: new StreamSource({
                    read: (start, end) => {
                        budget.read(end - start);
                        signal.throwIfAborted();
                        return read(start, end - start, signal);
                    },
                    getSize: () => size,
                    prefetchProfile: 'fileSystem',
                    maxCacheSize: 4 * 1024 * 1024,
                }),
            });
            activeInput = input;
            try {
                const track = await input.getPrimaryVideoTrack();
                if (!track) {
                    throw new Error('No video track');
                }
                const duration = (await input.getDurationFromMetadata()) || declaredDuration;
                if (!duration || !Number.isFinite(duration) || duration <= 0) {
                    throw new Error('Invalid duration');
                }
                const tracks = (await input.getAudioTracks()).slice(0, 32);
                const audio = await firstPlayableAudio(tracks, track, MediaSourceClass);
                // TODO: Try audio conversion adapters here after exhausting native passthrough.
                if (tracks.length && !audio) {
                    throw new Error('Unsupported audio');
                }
                budget.startFragment();
                await playFrom(video, MediaSourceClass, track, audio, duration, time, resume, signal, budget);
            } finally {
                input.dispose();
                if (activeInput === input) {
                    activeInput = undefined;
                }
            }
        },
        dispose: () => activeInput?.dispose(),
    };
}

type PlaybackAudioTrack = {
    track: InputAudioTrack;
    codec: AudioCodec;
    config: AudioDecoderConfig;
};

function getPlaybackMimeType(videoCodec: string, audioCodec?: string) {
    const codecs = audioCodec ? `${videoCodec},${audioCodec}` : videoCodec;
    return `video/mp4; codecs="${codecs}"`;
}

/** Only offer tracks the MP4 remuxer can write and this browser can play with the video. */
async function firstPlayableAudio(
    tracks: InputAudioTrack[],
    videoTrack: InputVideoTrack,
    MediaSourceClass: typeof MediaSource
): Promise<PlaybackAudioTrack | undefined> {
    const videoConfig = await videoTrack.getDecoderConfig();
    if (!videoConfig) {
        throw new Error('Unsupported video codec');
    }
    const supportedCodecs = new Mp4OutputFormat().getSupportedAudioCodecs();

    for (const track of tracks) {
        try {
            const codec = await track.getCodec();
            if (!codec || !supportedCodecs.includes(codec)) {
                continue;
            }
            // Mediabunny may scan for the first packet to distinguish DTS variants.
            // Skip that scan on browsers that cannot play any DTS variant with this video.
            if (
                codec === 'dts' &&
                !['dtsc', 'dtsh', 'dtsl', 'dtse'].some((variant) =>
                    MediaSourceClass.isTypeSupported(getPlaybackMimeType(videoConfig.codec, variant))
                )
            ) {
                continue;
            }
            const config = await track.getDecoderConfig();
            if (config && MediaSourceClass.isTypeSupported(getPlaybackMimeType(videoConfig.codec, config.codec))) {
                return { track, codec, config };
            }
        } catch {
            // A malformed audio track should not prevent use of the other tracks.
        }
    }
}

/** Remux from the preceding keyframe, preserving the source timestamps across seeks. */
async function playFrom(
    video: HTMLVideoElement,
    MediaSourceClass: typeof MediaSource,
    videoTrack: InputVideoTrack,
    audio: PlaybackAudioTrack | undefined,
    duration: number,
    start: number,
    resume: boolean,
    signal: AbortSignal,
    budget: ReturnType<typeof createPlaybackBudget>
) {
    const videoCodec = await videoTrack.getCodec();
    const videoConfig = await videoTrack.getDecoderConfig();
    if (!videoCodec || !videoConfig) {
        throw new Error('Unsupported video codec');
    }
    const mime = getPlaybackMimeType(videoConfig.codec, audio?.config.codec);

    const { ms, buffer } = await openMediaSource(video, MediaSourceClass, mime, duration, start, resume, signal);
    const writer = createMediaOutput(
        video,
        buffer,
        new Mp4OutputFormat({ fastStart: 'fragmented', minimumFragmentDuration: 1, onMoof: budget.startFragment }),
        start,
        signal
    );
    const { output } = writer;
    try {
        const videoSource = new EncodedVideoPacketSource(videoCodec);
        output.addVideoTrack(videoSource, { rotation: await videoTrack.getRotation(), decoderConfig: videoConfig });
        const audioSource = audio ? new EncodedAudioPacketSource(audio.codec) : undefined;
        if (audioSource && audio) {
            output.addAudioTrack(audioSource, { decoderConfig: audio.config });
        }
        signal.throwIfAborted();
        await output.start();
        const videoPackets = new EncodedPacketSink(videoTrack);
        const keyframe = start ? await videoPackets.getKeyPacket(start) : null;
        signal.throwIfAborted();
        const copyVideo = async () => {
            for await (const packet of videoPackets.packets(keyframe ?? undefined)) {
                signal.throwIfAborted();
                budget.addPacket(packet.byteLength);
                await videoSource.add(packet, { decoderConfig: videoConfig });
            }
            videoSource.close();
        };
        const copyAudio = async () => {
            if (!audioSource || !audio) {
                return;
            }
            const packets = new EncodedPacketSink(audio.track);
            const first = keyframe ? await packets.getPacket(keyframe.timestamp) : null;
            signal.throwIfAborted();
            for await (const packet of packets.packets(first ?? undefined)) {
                signal.throwIfAborted();
                budget.addPacket(packet.byteLength);
                await audioSource.add(packet, { decoderConfig: audio.config });
            }
            audioSource.close();
        };
        await Promise.all([copyVideo(), copyAudio()]);
        signal.throwIfAborted();
        await writer.finish();
        if (ms.readyState === 'open') {
            ms.endOfStream();
        }
    } finally {
        await writer.dispose();
    }
}
