import { assert, expect, it, vi } from 'vitest';

import { VideoPlayer } from '../testing/pageObjects';
import { createVitestBrowserPageDriver } from '../testing/vitestBrowserPageDriver';
import { mountNativeVideoPlayer } from './mountPlayer';

it('plays and seeks the original MP4 with Proton Stream controls and releases it on close', async () => {
    const mount = document.body.appendChild(document.createElement('div'));
    const url = new URL('./fixtures/two-tracks.mp4', import.meta.url).href;
    const onError = vi.fn();
    const driver = createVitestBrowserPageDriver();
    const player = new VideoPlayer(driver);
    const onReady = vi.fn();
    const dispose = mountNativeVideoPlayer(mount, url, onError, 95, onReady);
    const video = mount.querySelector('video');
    try {
        assert(video);
        expect(mount.textContent).toContain('0:00 / 1:35');
        await expect.poll(() => video.readyState).toBeGreaterThanOrEqual(video.HAVE_FUTURE_DATA);
        // readyState can advance before the canplay handler attempts autoplay.
        await expect.poll(() => onReady.mock.calls.length).toBe(1);
        if (video.paused) {
            await player.resume.click();
        }
        await player.waitForPlaying();
        await expect.poll(() => video.currentTime).toBeGreaterThan(0);
        await player.button('Pause').click();
        await player.waitForPaused();
        await player.seekTo(65);
        await expect.poll(() => !video.seeking && Math.abs(video.currentTime - 65) < 0.1).toBe(true);
        await player.changeSpeed(1.5);
        expect(video.playbackRate).toBe(1.5);
        expect(video.currentSrc).toBe(url);
        expect(onReady).toHaveBeenCalledOnce();
    } finally {
        dispose();
        mount.remove();
    }
    expect(video.paused).toBe(true);
    expect(video.getAttribute('src')).toBeNull();
    expect(onError).not.toHaveBeenCalled();
    await driver.expect.hidden(player.video);
});
