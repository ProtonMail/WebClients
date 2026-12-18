import type { Result } from '../../sdk';

// The frame only sends these codes. Never transfer an exception, its cause or parser text.
export const playbackErrorCodes = [
    'unsupported_browser',
    'unsupported_video',
    'unsupported_audio',
    'unsupported_aac_layout',
    'unsupported_codec',
    'missing_video',
    'missing_audio',
    'invalid_duration',
    'delayed_start',
    'track_limit',
    'read_limit',
    'packet_limit',
    'range_read',
    'invalid_range',
    'buffer_eviction',
    'buffer_quota',
    'media_output',
    'media_decode',
    'audio_conversion',
    'needs_dolby',
    'driver',
    'startup',
    'duplicate_mount',
] as const;

export type PlaybackErrorCode = (typeof playbackErrorCodes)[number];

export class PlaybackError extends Error {
    constructor(readonly code: PlaybackErrorCode) {
        super('Proton Stream playback failed');
        this.name = 'PlaybackError';
    }
}

export function classifyPlaybackError(error: unknown, fallback: PlaybackErrorCode): PlaybackErrorCode {
    if (error instanceof PlaybackError) {
        return error.code;
    }
    if (error instanceof DOMException && error.name === 'QuotaExceededError') {
        return 'buffer_quota';
    }
    return fallback;
}

// Keep library exceptions inside the sandbox and return a typed failure to the player.
export function withPlaybackResult<T>(play: (request: T) => Promise<void>) {
    return async (request: T): Promise<Result<void, PlaybackErrorCode>> => {
        try {
            await play(request);
            return { ok: true, value: undefined };
        } catch (error) {
            return { ok: false, error: classifyPlaybackError(error, 'driver') };
        }
    };
}
