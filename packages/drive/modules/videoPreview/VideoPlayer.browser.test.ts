import { afterEach, beforeEach, expect, it } from 'vitest';

import { VideoPlayer } from '../testing/pageObjects';
import { createVitestBrowserPageDriver } from '../testing/vitestBrowserPageDriver';
import { mountTestVideo } from './VideoPlayer.setup';

const driver = createVitestBrowserPageDriver();
const player = new VideoPlayer(driver);
let media: Awaited<ReturnType<typeof mountTestVideo>>;

beforeEach(async () => {
    media = await mountTestVideo();
    await player.waitForPaused();
});

afterEach(() => {
    media.close();
    expect(media.failures).toEqual([]);
});

async function waitForPosition(seconds: number) {
    const { video } = media;
    await expect
        .poll(() => !video.seeking && video.readyState >= 3 && Math.abs(video.currentTime - seconds) < 1)
        .toBe(true);
}

it('plays, pauses, resumes from the overlay and pauses by clicking the picture', async () => {
    await player.button('Play').click();
    await player.waitForPlaying();
    await expect.poll(() => media.video.currentTime).toBeGreaterThan(0);
    await player.button('Pause').click();
    await player.waitForPaused();
    await player.resume.click();
    await player.waitForPlaying();
    await player.video.click();
    await player.waitForPaused();
    expect(media.video.paused).toBe(true);
});

it('keeps playback stable when the space bar repeats after resuming', async () => {
    await player.resume.click();
    await player.waitForPlaying();
    expect(document.activeElement).toBe(media.video);
    media.video.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', repeat: true }));
    expect(media.video.paused).toBe(false);
    await driver.actions.press(player.video, 'Space');
    await player.waitForPaused();
});

it('unmutes with the volume slider and restores the level after muting', async () => {
    await driver.actions.press(player.volume, 'ArrowRight');
    await driver.expect.visible(player.button('Mute'));
    expect(media.video.volume).toBeCloseTo(0.05);
    await player.button('Mute').click();
    await driver.expect.value(player.volume, '0');
    await player.button('Unmute').click();
    await driver.expect.value(player.volume, '0.05');
    expect(media.video.muted).toBe(false);
});

it('keeps the entire painted volume thumb inside the pointer target at both limits', async () => {
    // Start outside the volume group even if a previous test left the pointer on its button.
    await player.button('Play').hover();
    await player.button('Unmute').hover();
    await driver.expect.visible(player.volume);
    for (const key of ['Home', 'End']) {
        await driver.actions.press(player.volume, key);
        await driver.expect.value(player.volume, key === 'Home' ? '0' : '1');
        const volume = document.activeElement;
        if (!(volume instanceof HTMLInputElement)) {
            throw new Error('Volume slider did not receive focus');
        }
        const rail = volume.previousElementSibling;
        const thumb = rail?.firstElementChild?.firstElementChild;
        if (!thumb || !rail) {
            throw new Error('Missing volume track');
        }
        await expect
            .poll(() => {
                const rect = thumb.getBoundingClientRect();
                const track = rail.getBoundingClientRect();
                const y = rect.top + rect.height / 2;
                return (
                    track.width >= 48 &&
                    Math.abs(rect.left + rect.width / 2 - (key === 'Home' ? track.left : track.right)) < 1 &&
                    document.elementFromPoint(rect.left - 1, y) === volume &&
                    document.elementFromPoint(rect.right + 1, y) === volume
                );
            })
            .toBe(true);
    }
});

it('changes speed and keeps it across a seek outside the buffer', async () => {
    await player.changeSpeed(2);
    expect(media.video.playbackRate).toBe(2);
    await player.seekTo(65);
    await waitForPosition(65);
    await player.waitForPaused();
    expect(media.video.playbackRate).toBe(2);
});

it('dismisses the audio menu with Escape and by clicking outside it', async () => {
    await player.openAudioMenu();
    await player.closeAudioMenu();
    await player.openAudioMenu();
    await player.button('Unmute').click();
    await driver.expect.hidden(player.audio);
});

it('switches audio while paused and playing, then honors pause during a delayed seek', async () => {
    await driver.actions.press(player.video, 'ArrowRight');
    await waitForPosition(5);
    const second = await player.selectAudioTrack('last');
    await player.waitForPaused();
    await waitForPosition(5);
    expect(media.audioId).toBe(second);
    expect(media.video.paused).toBe(true);
    await player.resume.click();
    await player.waitForPlaying();
    const first = await player.selectAudioTrack('first');
    await player.waitForPlaying();
    await waitForPosition(5);
    expect(media.audioId).toBe(first);
    expect(first).not.toBe(second);
    expect(media.video.paused).toBe(false);
    media.delayReads();
    await player.seekTo(65);
    await driver.expect.visible(player.loading);
    await player.button('Pause').click();
    await driver.expect.visible(player.button('Play'));
    media.releaseReads();
    await waitForPosition(65);
    await player.waitForPaused();
    expect(media.audioId).toBe(first);
    expect(media.video.paused).toBe(true);
});

it('resumes at the last requested position after rapid seeks while a read is pending', async () => {
    await player.resume.click();
    await player.waitForPlaying();
    media.delayReads();
    try {
        await player.seekTo(65);
        await driver.expect.visible(player.loading);
        for (const target of [5, 62, 11, 66, 14]) {
            await player.seekTo(target);
        }
    } finally {
        media.releaseReads();
    }
    await waitForPosition(14);
    await player.waitForPlaying();
});

it('previews a timestamp on hover without seeking, then seeks with the timeline', async () => {
    await player.verifyTimelineHint('0:36');
    expect(media.video.currentTime).toBe(0);
    await player.position.click();
    await waitForPosition(36);
    await player.waitForPaused();
});

it('keeps mute and audio choices available when the small layout hides the volume slider', async () => {
    // Start outside the volume group even if a previous test left the pointer on its button.
    await player.button('Play').hover();
    await player.button('Unmute').hover();
    await driver.expect.visible(player.volume);
    media.resize(350);
    await driver.expect.hidden(player.volume);
    await player.button('Unmute').click();
    await driver.expect.visible(player.button('Mute'));
    await player.verifyAudioTrackCount(2);
    media.resize(640);
    await player.button('Mute').hover();
    await driver.expect.visible(player.volume);
});

it('enters and exits fullscreen without starting playback', async () => {
    await player.enterAndExitFullscreen();
    await player.waitForPaused();
});

it('reads frame quality only while performance details are expanded', async () => {
    await expect.poll(() => media.sample?.width ?? 0).toBeGreaterThan(0);
    expect(media.sample?.totalFrames).toBeUndefined();
    await media.monitorPerformance(true);
    expect(media.sample?.totalFrames).toBeDefined();
    await media.monitorPerformance(false);
    const last = media.sample;
    await player.resume.click();
    await expect.poll(() => media.video.currentTime, { timeout: 5000 }).toBeGreaterThan(1.5);
    expect(media.sample).toBe(last);
});

it('reports a track switch superseded by seeks while reads are pending', async () => {
    await expect.poll(() => media.sample?.width ?? 0).toBeGreaterThan(0);
    expect(media.profile?.details).toMatchObject({ format: 'mkv', audioTracks: 2 });
    await expect.poll(() => media.profile?.details?.videoMbps ?? 0).toBeGreaterThan(0);
    expect(media.profile?.details?.fps).toBeGreaterThan(0);
    media.delayReads();
    let audio;
    try {
        audio = await player.selectAudioTrack('last');
        await driver.expect.visible(player.loading);
        await player.seekTo(42);
        await player.seekTo(17);
        await expect.poll(() => media.events.filter((e) => e === 'seek_request').length).toBe(2);
    } finally {
        media.releaseReads();
    }
    await waitForPosition(17);
    expect(media.audioId).toBe(audio);
    expect(media.events).toContain('audio_change');
    expect(media.events).toContain('superseded');
    expect(media.events).toContain('restart_ready');
});
