import { PlaybackError, classifyPlaybackError, withPlaybackResult } from './playbackError';

it.each([
    [new PlaybackError('unsupported_audio'), 'unsupported_audio'],
    [new PlaybackError('audio_conversion'), 'audio_conversion'],
    [new DOMException('private-file.mov', 'QuotaExceededError'), 'buffer_quota'],
    [new Error('private-file.mov', { cause: new Error('private path') }), 'driver'],
    [{ code: 'private-file.mov' }, 'driver'],
] as const)('returns only an allowlisted code when a driver fails', async (error, code) => {
    const play = withPlaybackResult(async () => {
        throw error;
    });
    await expect(play(undefined)).resolves.toEqual({ ok: false, error: code });
});

it('keeps range and buffer errors distinct from a Dolby conversion failure', () => {
    expect(classifyPlaybackError(new DOMException('Buffer full', 'QuotaExceededError'), 'audio_conversion')).toBe(
        'buffer_quota'
    );
    expect(classifyPlaybackError(new PlaybackError('read_limit'), 'audio_conversion')).toBe('read_limit');
    expect(classifyPlaybackError(new Error('Decoder failed'), 'audio_conversion')).toBe('audio_conversion');
});
