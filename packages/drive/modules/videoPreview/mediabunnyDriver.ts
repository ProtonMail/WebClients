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

import { createMatroskaAacTimeline } from './aacTimeline';
import { type AudioTranscoder, getTranscodeOutput } from './dolbyOutput';
import { classifyCodecs } from './mediaCodecs';
import { createMediaOutput, openMediaSource } from './mediaOutput';
import type { MediaProfile } from './mediaProfile';
import type { VideoPlaybackDriver } from './mountPlayback';
import { createPlaybackBudget } from './playbackBudget';
import { PlaybackError, classifyPlaybackError, withPlaybackResult } from './playbackError';

declare global {
    interface Window {
        ManagedMediaSource?: typeof MediaSource;
    }
}

function detectedFormat(
    format: Awaited<ReturnType<Input['getFormat']>>
): NonNullable<MediaProfile['details']>['format'] {
    if (format === MATROSKA) {
        return 'mkv';
    }
    if (format === WEBM) {
        return 'webm';
    }
    return format === QTFF ? 'quicktime' : 'mp4';
}

export function createMediabunnyDriver(
    read: (offset: number, length: number, signal: AbortSignal) => Promise<Uint8Array<ArrayBuffer>>,
    size: number,
    declaredDuration?: number,
    addConvertedAudio?: AudioTranscoder
): VideoPlaybackDriver {
    const MediaSourceClass = window.MediaSource ?? window.ManagedMediaSource;
    if (!MediaSourceClass) {
        throw new PlaybackError('unsupported_browser');
    }
    let allowDtsConversion = true;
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
                    tracks = [primary, ...tracks.filter((other) => other.id !== primary.id)];
                }
                const candidates =
                    request.audioId === undefined ? tracks : tracks.filter(({ id }) => id === request.audioId);
                const { choices, onlyDts } = await playableAudio(
                    candidates,
                    track,
                    MediaSourceClass,
                    outputFormat,
                    format === MATROSKA && allowDtsConversion,
                    signal
                );
                const id =
                    request.audioId ??
                    (format === MATROSKA
                        ? (choices.find(({ mode }) => mode === 'copy') ?? choices[0])?.track.id
                        : tracks[0]?.id);
                const audio = choices.find(({ track }) => track.id === id);
                if (tracks.length && !audio) {
                    if (format !== MATROSKA || request.audioId !== undefined || !onlyDts) {
                        throw new PlaybackError('unsupported_audio');
                    }
                    signal.throwIfAborted();
                    request.onUnsupportedDts();
                }
                if (isIso && audio?.mode === 'copy' && audio.codec === 'aac' && usesAacProgramConfig(audio.config)) {
                    throw new PlaybackError('unsupported_aac_layout');
                }
                // Request the full player before exposing tracks or attaching a media source.
                if (audio && !addConvertedAudio && choices.some(({ mode }) => mode === 'convert')) {
                    throw new PlaybackError('needs_dolby');
                }
                if (audio && request.audioId === undefined) {
                    const options = await Promise.all(
                        choices.map(async ({ track }) => {
                            const name = await track.getName().catch(() => null);
                            const language = await track.getLanguageCode().catch(() => 'und');
                            return {
                                id: track.id,
                                name: name?.trim().slice(0, 64) || (language === 'und' ? '' : language.slice(0, 8)),
                            };
                        })
                    );
                    signal.throwIfAborted();
                    request.onAudioTracks(options, audio.track.id);
                }
                budget.startFragment();
                try {
                    await playFrom(
                        request,
                        MediaSourceClass,
                        track,
                        audio,
                        duration,
                        budget,
                        outputFormat,
                        {
                            format: detectedFormat(format),
                            audioTracks: tracks.length,
                        },
                        addConvertedAudio
                    );
                } catch (error) {
                    signal.throwIfAborted();
                    if (
                        audio?.mode !== 'convert' ||
                        audio.input !== 'dts' ||
                        classifyPlaybackError(error, 'driver') !== 'audio_conversion'
                    ) {
                        throw error;
                    }
                    // Retry once, even if several tracks require the same unavailable decoder.
                    allowDtsConversion = false;
                    request.retryAudio();
                }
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

type PlaybackAudioTrack = { track: InputAudioTrack; codecString: string } & (
    | { mode: 'copy'; codec: AudioCodec; config: AudioDecoderConfig }
    | { mode: 'convert'; input: 'dolby' | 'dts'; channels: number; codec: 'aac' | 'opus'; sampleRate: number }
);

type PlaybackFormat = Mp4OutputFormat | WebMOutputFormat;

function usesAacProgramConfig({ description }: AudioDecoderConfig): boolean {
    if (!description) {
        return false;
    }
    const bytes = ArrayBuffer.isView(description)
        ? new Uint8Array(description.buffer, description.byteOffset, description.byteLength)
        : new Uint8Array(description);
    if (bytes.length < 2 || bytes[0] >> 3 !== 2) {
        return false;
    }
    // AAC-LC AudioSpecificConfig starts with a 5-bit audio object type and a 4-bit sample-rate index.
    // Index 15 is followed by a 24-bit explicit rate. A zero channel configuration uses a PCE.
    const sampleRateIndex = ((bytes[0] & 7) << 1) | (bytes[1] >> 7);
    const channelByte = sampleRateIndex === 15 ? 4 : 1;
    // Media Source can claim support for AAC-LC but reject this layout after appending media.
    return bytes.length > channelByte && (bytes[channelByte] & 0x78) === 0;
}

function getPlaybackMimeType(format: PlaybackFormat, videoCodec: string, audioCodec?: string) {
    const codecs = audioCodec ? `${videoCodec},${audioCodec}` : videoCodec;
    return `${format.mimeType}; codecs="${codecs}"`;
}

/** Only offer tracks the selected remuxer can write and this browser can play with the video. */
async function playableAudio(
    tracks: InputAudioTrack[],
    videoTrack: InputVideoTrack,
    MediaSourceClass: typeof MediaSource,
    format: PlaybackFormat,
    allowDtsConversion: boolean,
    signal: AbortSignal
) {
    const choices: PlaybackAudioTrack[] = [];
    let dtsTracks = 0;
    const videoConfig = await videoTrack.getDecoderConfig();
    if (!videoConfig) {
        throw new PlaybackError('unsupported_video');
    }
    const supportedCodecs = format.getSupportedAudioCodecs();

    const supportsAudio = (codec: string) =>
        MediaSourceClass.isTypeSupported(getPlaybackMimeType(format, videoConfig.codec, codec));
    const audioOutputs = new Map<number, ReturnType<typeof getTranscodeOutput>>();
    for (const track of tracks) {
        signal.throwIfAborted();
        try {
            const codec = await track.getCodec();
            if (codec === 'dts') {
                dtsTracks++;
                if (!allowDtsConversion && !['dtsc', 'dtsh', 'dtsl', 'dtse'].some(supportsAudio)) {
                    continue;
                }
            }
            const dolby = codec === 'ac3' || codec === 'eac3';
            const dts = allowDtsConversion && codec === 'dts';
            if (!codec || (!supportedCodecs.includes(codec) && !dolby && !dts)) {
                continue;
            }
            const config = await track.getDecoderConfig();
            if (!config) {
                continue;
            }
            if (supportedCodecs.includes(codec) && supportsAudio(config.codec)) {
                choices.push({ track, mode: 'copy', codec, config, codecString: config.codec });
            } else if ((dolby || (dts && config.codec === 'dtsc')) && [1, 2, 6, 8].includes(config.numberOfChannels)) {
                let output = audioOutputs.get(config.sampleRate);
                if (!output) {
                    output = getTranscodeOutput(
                        config.sampleRate,
                        (codec, codecString) => supportedCodecs.includes(codec) && supportsAudio(codecString)
                    );
                    audioOutputs.set(config.sampleRate, output);
                }
                const target = await output;
                if (target) {
                    choices.push({
                        track,
                        mode: 'convert',
                        input: dts ? 'dts' : 'dolby',
                        channels: config.numberOfChannels,
                        sampleRate: config.sampleRate,
                        ...target,
                    });
                }
            }
        } catch {
            // A malformed audio track should not prevent use of the other tracks.
        }
    }
    return { choices, onlyDts: dtsTracks > 0 && dtsTracks === tracks.length };
}

/** Remux from the preceding keyframe, preserving the source timestamps across seeks. */
async function playFrom(
    { video, time: start, signal, onProfile }: Parameters<VideoPlaybackDriver['play']>[0],
    MediaSourceClass: typeof MediaSource,
    videoTrack: InputVideoTrack,
    audio: PlaybackAudioTrack | undefined,
    duration: number,
    budget: ReturnType<typeof createPlaybackBudget>,
    format: PlaybackFormat,
    sourceInfo: Pick<NonNullable<MediaProfile['details']>, 'format' | 'audioTracks'>,
    addConvertedAudio?: AudioTranscoder
) {
    const videoCodec = await videoTrack.getCodec();
    const profile = classifyCodecs(
        videoCodec,
        audio?.mode === 'convert' ? audio.input : audio?.codec,
        audio?.mode === 'convert'
    );
    const config = audio?.mode === 'copy' ? audio.config : audio;
    const details: NonNullable<MediaProfile['details']> = {
        ...sourceInfo,
        duration: Number.isFinite(duration) && duration > 0 ? duration : undefined,
        channels: audio?.mode === 'copy' ? audio.config.numberOfChannels : audio?.channels,
        sampleRate: config?.sampleRate,
        outputCodec: audio?.mode === 'convert' ? audio.codec : undefined,
    };
    const publish = () => {
        if (!signal.aborted) {
            onProfile?.({ ...profile, details: { ...details } });
        }
    };
    publish();
    const videoConfig = await videoTrack.getDecoderConfig();
    if (!videoCodec || !videoConfig) {
        throw new PlaybackError('unsupported_video');
    }
    const mime = getPlaybackMimeType(format, videoConfig.codec, audio?.codecString);

    const { ms, buffer } = await openMediaSource(video, MediaSourceClass, mime, duration, start, signal);
    const writer = createMediaOutput(video, buffer, format, start, signal);
    const { output } = writer;
    try {
        const videoSource = new EncodedVideoPacketSource(videoCodec);
        output.addVideoTrack(videoSource, {
            rotation: format.supportsVideoTransformationMetadata ? await videoTrack.getRotation() : undefined,
            decoderConfig: videoConfig,
        });
        const encoded = audio?.mode === 'copy' ? new EncodedAudioPacketSource(audio.codec) : undefined;
        const convert =
            audio?.mode === 'convert'
                ? addConvertedAudio?.(output, audio.input, audio.codec, audio.sampleRate, duration, signal)
                : undefined;
        if (encoded && audio?.mode === 'copy') {
            output.addAudioTrack(encoded, { decoderConfig: audio.config });
        }
        signal.throwIfAborted();
        await output.start();
        const videoPackets = new EncodedPacketSink(videoTrack);
        const keyframe = start ? await videoPackets.getKeyPacket(start) : null;
        signal.throwIfAborted();
        async function* budgetedPackets(
            sink: EncodedPacketSink,
            first: typeof keyframe,
            source?: EncodedVideoPacketSource | EncodedAudioPacketSource
        ) {
            // Estimate the source rates from the first two seconds already being remuxed.
            // Do not probe the rest of the file or count remux overhead as encoded data.
            let seconds = 0;
            let bytes = 0;
            let packets = 0;
            for await (const packet of sink.packets(first ?? undefined)) {
                signal.throwIfAborted();
                budget.addPacket(packet.byteLength);
                if (onProfile && seconds < 2 && packets < 512 && packet.duration > 0) {
                    seconds += packet.duration;
                    bytes += packet.byteLength;
                    packets++;
                    if (seconds >= 2 && Number.isFinite(seconds)) {
                        if (sink === videoPackets) {
                            details.fps = packets / seconds;
                            details.videoMbps = (8 * bytes) / seconds / 1e6;
                        } else {
                            details.audioKbps = (8 * bytes) / seconds / 1000;
                        }
                        publish();
                    }
                }
                yield packet;
            }
            source?.close();
        }
        const picture = budgetedPackets(videoPackets, keyframe, videoSource);
        const soundtrack = audio && new EncodedPacketSink(audio.track);
        const first = soundtrack && keyframe ? await soundtrack.getPacket(keyframe.timestamp) : null;
        const sound = soundtrack && budgetedPackets(soundtrack, first, encoded);
        // Keep video reads close to audio even when the software decoder is slower.
        // Independent producers can evict unread pages and exhaust the fragment read budget.
        const videoMetadata = { decoderConfig: videoConfig };
        async function* interleave(packets: NonNullable<typeof sound>) {
            try {
                let frame = await picture.next();
                for await (const packet of packets) {
                    while (!frame.done && frame.value.timestamp <= packet.timestamp) {
                        await videoSource.add(frame.value, videoMetadata);
                        frame = await picture.next();
                    }
                    yield packet;
                }
                if (!frame.done) {
                    await videoSource.add(frame.value, videoMetadata);
                }
            } catch (error) {
                // A demux or video failure must not trigger the DTS audio retry.
                throw new PlaybackError(classifyPlaybackError(error, 'driver'));
            }
        }
        if (sound && audio?.mode === 'copy' && encoded) {
            const normalize =
                sourceInfo.format === 'mkv' && audio.codec === 'aac'
                    ? createMatroskaAacTimeline(audio.config.description)
                    : undefined;
            for await (const packet of interleave(sound)) {
                await encoded.add(normalize ? normalize(packet) : packet, { decoderConfig: audio.config });
            }
        } else if (sound && convert) {
            await convert(interleave(sound)).catch((error) => {
                signal.throwIfAborted();
                throw new PlaybackError(classifyPlaybackError(error, 'audio_conversion'));
            });
        }
        for await (const packet of picture) {
            await videoSource.add(packet, videoMetadata);
        }
        signal.throwIfAborted();
        await writer.finish();
        if (ms.readyState === 'open') {
            ms.endOfStream();
        }
    } finally {
        await writer.dispose();
    }
}
