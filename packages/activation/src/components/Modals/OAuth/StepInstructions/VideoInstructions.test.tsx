import { fireEvent, render, screen } from '@testing-library/react';

import { VideoInstructions } from './VideoInstructions';

describe('VideoInstructions', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('autoplays muted and inline', () => {
        render(<VideoInstructions data-testid="instructions-video" />);

        const video = screen.getByTestId('instructions-video');
        expect(video).toHaveAttribute('autoplay');
        expect(video).toHaveAttribute('playsinline');
        expect(video).toHaveProperty('muted', true);
    });

    it('reveals the labeled replay control when playback ends and hides it when replaying', () => {
        const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
        render(<VideoInstructions data-testid="instructions-video" />);

        const video = screen.getByTestId('instructions-video');
        const replay = screen.getByRole('button', { name: 'Replay video' });
        expect(replay).toHaveAttribute('title', 'Click to replay the video');
        expect(replay).not.toHaveClass('video-ended');

        fireEvent.ended(video);
        expect(replay).toHaveClass('video-ended');

        fireEvent.click(replay);
        expect(play).toHaveBeenCalledOnce();
        expect(replay).not.toHaveClass('video-ended');
    });
});
