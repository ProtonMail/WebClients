import { PlaybackError, withPlaybackResult } from './playbackError';

it.each([
    [new PlaybackError('unsupported_audio'), 'unsupported_audio'],
    [new DOMException('private-file.mov', 'QuotaExceededError'), 'buffer_quota'],
    [new Error('private-file.mov', { cause: new Error('private path') }), 'driver'],
    [{ code: 'private-file.mov' }, 'driver'],
] as const)('returns only an allowlisted code when a driver fails', async (error, code) => {
    const play = withPlaybackResult(async () => {
        throw error;
    });
    await expect(play(undefined)).resolves.toEqual({ ok: false, error: code });
});
