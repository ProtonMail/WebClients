import {
    Input,
    MATROSKA,
    WEBM,
    MP4,
    QTFF,
    WebMOutputFormat,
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
import { PlaybackError, withPlaybackResult } from './playbackError';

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
        throw new PlaybackError('unsupported_browser');
    }
    let activeInput: Input | undefined;
    return {
        play: withPlaybackResult(async (request) => {
            const { signal } = request;
            // A demuxer can keep scanning unindexed clusters after the writer stops.
            // Give each seek its own input so it cannot use the next request's signal.
            signal.throwIfAborted();
            const budget = createPlaybackBudget();
            const input = new Input({
                formats: [MATROSKA, WEBM, MP4, QTFF],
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
            // Stop background prefetches as soon as a seek supersedes this input.
            const dispose = () => input.dispose();
            signal.addEventListener('abort', dispose, { once: true });
            try {
                const track = await input.getPrimaryVideoTrack();
                if (!track) {
                    throw new PlaybackError('missing_video');
                }
                const format = await input.getFormat();
                const isIso = format === MP4 || format === QTFF;
                // A long initial gap can leave MediaSource waiting at time zero. Let Drive handle
                // these timelines natively while allowing short codec delays.
                if (isIso && (await track.getFirstTimestamp()) > 0.25) {
                    throw new PlaybackError('delayed_start');
                }
                // Fragmented MP4 may omit the duration. Keep the lookup under the metadata read budget.
                const duration =
                    (await input.getDurationFromMetadata()) ||
                    declaredDuration ||
                    (isIso ? await track.computeDuration() : undefined);
                if (!duration || !Number.isFinite(duration) || duration <= 0) {
                    throw new PlaybackError('invalid_duration');
                }
                const outputFormat =
                    format === WEBM
                        ? new WebMOutputFormat({
                              appendOnly: true,
                              minimumClusterDuration: 1,
                              onCluster: budget.startFragment,
                          })
                        : new Mp4OutputFormat({
                              fastStart: 'fragmented',
                              minimumFragmentDuration: 1,
                              onMoof: budget.startFragment,
                          });
                // Preserve the default soundtrack on formats Drive can already play natively.
                let tracks = await input.getAudioTracks();
                if (format === MATROSKA) {
                    tracks = tracks.slice(0, 32);
                } else if (tracks.length > 1) {
                    if (tracks.length > 32) {
                        throw new PlaybackError('track_limit');
                    }
                    const primary = await input.getPrimaryAudioTrack();
                    if (!primary) {
                        throw new PlaybackError('missing_audio');
                    }
                    tracks = [primary];
                }
                const audio = await firstPlayableAudio(tracks, track, MediaSourceClass, outputFormat);
                // TODO: Try audio conversion adapters here after exhausting native passthrough.
                if (tracks.length && !audio) {
                    throw new PlaybackError('unsupported_audio');
                }
                budget.startFragment();
                await playFrom(request, MediaSourceClass, track, audio, duration, budget, outputFormat);
            } finally {
                signal.removeEventListener('abort', dispose);
                input.dispose();
                if (activeInput === input) {
                    activeInput = undefined;
                }
            }
        }),
        dispose: () => activeInput?.dispose(),
    };
}

type PlaybackAudioTrack = {
    track: InputAudioTrack;
    codec: AudioCodec;
    config: AudioDecoderConfig;
};

type PlaybackFormat = Mp4OutputFormat | WebMOutputFormat;

function getPlaybackMimeType(format: PlaybackFormat, videoCodec: string, audioCodec?: string) {
    const codecs = audioCodec ? `${videoCodec},${audioCodec}` : videoCodec;
    return `${format.mimeType}; codecs="${codecs}"`;
}

/** Only offer tracks the selected remuxer can write and this browser can play with the video. */
async function firstPlayableAudio(
    tracks: InputAudioTrack[],
    videoTrack: InputVideoTrack,
    MediaSourceClass: typeof MediaSource,
    format: PlaybackFormat
): Promise<PlaybackAudioTrack | undefined> {
    const videoConfig = await videoTrack.getDecoderConfig();
    if (!videoConfig) {
        throw new PlaybackError('unsupported_video');
    }
    const supportedCodecs = format.getSupportedAudioCodecs();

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
                    MediaSourceClass.isTypeSupported(getPlaybackMimeType(format, videoConfig.codec, variant))
                )
            ) {
                continue;
            }
            const config = await track.getDecoderConfig();
            if (
                config &&
                MediaSourceClass.isTypeSupported(getPlaybackMimeType(format, videoConfig.codec, config.codec))
            ) {
                return { track, codec, config };
            }
        } catch {
            // A malformed audio track should not prevent use of the other tracks.
        }
    }
}

/** Remux from the preceding keyframe, preserving the source timestamps across seeks. */
async function playFrom(
    { video, time: start, resume, signal }: Parameters<VideoPlaybackDriver['play']>[0],
    MediaSourceClass: typeof MediaSource,
    videoTrack: InputVideoTrack,
    audio: PlaybackAudioTrack | undefined,
    duration: number,
    budget: ReturnType<typeof createPlaybackBudget>,
    format: PlaybackFormat
) {
    const videoCodec = await videoTrack.getCodec();
    const videoConfig = await videoTrack.getDecoderConfig();
    if (!videoCodec || !videoConfig) {
        throw new PlaybackError('unsupported_video');
    }
    const mime = getPlaybackMimeType(format, videoConfig.codec, audio?.config.codec);

    const { ms, buffer } = await openMediaSource(video, MediaSourceClass, mime, duration, start, resume, signal);
    const writer = createMediaOutput(video, buffer, format, start, signal);
    const { output } = writer;
    try {
        const videoSource = new EncodedVideoPacketSource(videoCodec);
        output.addVideoTrack(videoSource, {
            rotation: format.supportsVideoTransformationMetadata ? await videoTrack.getRotation() : undefined,
            decoderConfig: videoConfig,
        });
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
