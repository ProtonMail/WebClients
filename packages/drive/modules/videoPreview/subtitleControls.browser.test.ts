import { expect, it } from 'vitest';

import { VideoPlayer } from '../testing/pageObjects';
import { createVitestBrowserPageDriver, saveScreenshot } from '../testing/vitestBrowserPageDriver';
import { mountTestVideo } from './VideoPlayer.setup';

it.each([
    'two-tracks.mkv',
    'with-subtitles.webm',
    'with-subtitles.mp4',
    'with-subtitles.mov',
    'with-subtitles-and-chapters.mov',
])('shows embedded subtitles on request, updates them after a seek and turns them off in %s', async (fixture) => {
    const player = new VideoPlayer(createVitestBrowserPageDriver());
    const media = await mountTestVideo({ subtitles: true, fixture });
    const activeText = () =>
        Array.from(media.video.textTracks)
            .filter((track) => track.mode === 'showing')
            .flatMap((track) => Array.from(track.activeCues ?? [], (cue) => (cue as VTTCue).text));
    try {
        await player.waitForPaused();
        const initialModes = fixture === 'with-subtitles.mp4' ? ['disabled', 'disabled'] : ['disabled'];
        await expect.poll(() => Array.from(media.video.textTracks, ({ mode }) => mode)).toEqual(initialModes);
        await player.seekTo(2);
        await expect.poll(() => media.video.currentTime).toBeCloseTo(2);
        expect(activeText()).toEqual([]);
        if (fixture === 'with-subtitles.mp4') {
            await saveScreenshot('proton-stream-mp4-subtitles-off');
        }
        await player.showSubtitleTrack('0');
        await expect.poll(activeText).toEqual(['First caption']);
        if (fixture === 'with-subtitles.mp4') {
            await saveScreenshot('proton-stream-mp4-subtitles-on');
        }

        await player.seekTo(66);
        await expect.poll(activeText).toEqual(['Later caption']);
        if (fixture === 'with-subtitles.mp4') {
            await player.showSubtitleTrack('1');
            await expect.poll(activeText).toEqual(['Alternate later caption']);
        }
        await player.showSubtitleTrack('');
        await expect.poll(activeText).toEqual([]);
        expect(media.video.paused).toBe(true);
        expect(media.failures).toEqual([]);
    } finally {
        media.close();
    }
});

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
