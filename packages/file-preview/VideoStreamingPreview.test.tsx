import { act, render } from '@testing-library/react';

import { VideoStreamingPreview } from './VideoStreamingPreview';
import { createStreamLoader } from './createStreamLoader';

it('keeps the splash until the mounted player is ready and resets it for another file', () => {
    const dispose = vi.fn();
    const mountPlayer = vi.fn((_mount: HTMLElement, _onReady: () => void) => dispose);
    const preview = render(<VideoStreamingPreview isLoading={false} videoStreaming={{ mountPlayer }} />);
    expect(preview.getByRole('status').getAttribute('aria-label')).toBe('Loading video…');
    expect(preview.getByText('Loading video…')).toBeInTheDocument();
    act(() => mountPlayer.mock.calls[0][1]());
    expect(preview.queryByRole('status')).toBeNull();
    preview.rerender(<VideoStreamingPreview isLoading={false} videoStreaming={{ mountPlayer }} />);
    expect(preview.queryByRole('status')).toBeNull();
    expect(mountPlayer).toHaveBeenCalledOnce();
    preview.rerender(<VideoStreamingPreview isLoading={false} videoStreaming={{ mountPlayer: () => vi.fn() }} />);
    expect(dispose).toHaveBeenCalledOnce();
    expect(preview.getByRole('status')).toBeTruthy();
    preview.unmount();
});

it('ignores short stalls and clears the buffering indicator when playback resumes', () => {
    vi.useFakeTimers();
    try {
        const loader = createStreamLoader('Loading video…');
        loader.show(true);
        vi.advanceTimersByTime(100);
        loader.show(false);
        vi.advanceTimersByTime(200);
        expect(loader.element.hidden).toBe(true);
        loader.show(true);
        vi.advanceTimersByTime(100);
        loader.show(true);
        vi.advanceTimersByTime(80);
        expect(loader.element.hidden).toBe(false);
        expect(loader.element.querySelector('svg')).toBeNull();
        loader.show(false);
        expect(loader.element.hidden).toBe(true);
    } finally {
        vi.useRealTimers();
    }
});
