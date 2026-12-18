import { expect, it } from 'vitest';

import { VideoPlayer } from '../testing/pageObjects';
import { createVitestBrowserPageDriver, saveScreenshot } from '../testing/vitestBrowserPageDriver';
import { mountTestVideo } from './VideoPlayer.setup';

it.each(['two-tracks.mkv', 'with-subtitles.webm'])(
    'shows embedded subtitles on request, updates them after a seek and turns them off in %s',
    async (fixture) => {
        const player = new VideoPlayer(createVitestBrowserPageDriver());
        const media = await mountTestVideo({ subtitles: true, fixture });
        const activeText = () =>
            Array.from(media.video.textTracks)
                .filter((track) => track.mode === 'showing')
                .flatMap((track) => Array.from(track.activeCues ?? [], (cue) => (cue as VTTCue).text));
        try {
            await player.waitForPaused();
            await player.seekTo(2);
            await expect.poll(() => media.video.currentTime).toBeCloseTo(2);
            expect(activeText()).toEqual([]);
            if (fixture === 'two-tracks.mkv') {
                await saveScreenshot('proton-stream-subtitles-off');
            }
            await player.showSubtitleTrack('0');
            await expect.poll(activeText).toEqual(['First caption']);
            if (fixture === 'two-tracks.mkv') {
                await saveScreenshot('proton-stream-subtitles-on');
            }

            await player.seekTo(66);
            await expect.poll(activeText).toEqual(['Later caption']);
            await player.showSubtitleTrack('');
            await expect.poll(activeText).toEqual([]);
            expect(media.video.paused).toBe(true);
            expect(media.failures).toEqual([]);
        } finally {
            media.close();
        }
    }
);

it('keeps playing when subtitle discovery fails', async () => {
    const player = new VideoPlayer(createVitestBrowserPageDriver());
    const media = await mountTestVideo({ subtitles: 'malformed' });
    try {
        await player.waitForPaused();
        await player.resume.click();
        await player.waitForPlaying();
        await expect.poll(() => media.video.currentTime).toBeGreaterThan(0);
        expect(media.video.textTracks.length).toBe(0);
        await expect.poll(() => media.subtitleFailures).toEqual(['subtitle_discovery']);
        expect(media.failures).toEqual([]);
    } finally {
        media.close();
    }
});
