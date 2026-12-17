import { act, renderHook } from '@testing-library/react';

import { useDictation } from './useDictation';

afterEach(() => vi.unstubAllGlobals());

it('stops an active recording when the editor scope changes', async () => {
    const stop = vi.fn();
    const close = vi.fn();
    vi.stubGlobal('navigator', {
        mediaDevices: { getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [{ stop }] }) },
    });
    vi.stubGlobal(
        'WebSocket',
        vi.fn(function () {
            return { close };
        })
    );
    const onTranscriptUpdate = vi.fn();
    const { result, rerender } = renderHook(({ editorScope }) => useDictation({ editorScope, onTranscriptUpdate }), {
        initialProps: { editorScope: {} },
    });

    await act(async () => result.current.toggleDictation());
    expect(result.current.isDictating).toBe(true);
    rerender({ editorScope: {} });

    expect(result.current.isDictating).toBe(false);
    expect(stop).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledTimes(1);
});
