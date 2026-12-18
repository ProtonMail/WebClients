import type { PageDriver, PageLocator } from './driver';

/** The player's own document, inside the Proton Stream frame in Drive. */
export class VideoPlayer {
    readonly audio: PageLocator;
    readonly speed: PageLocator;
    readonly position: PageLocator;
    /** Large screens only. Small screens keep the mute button. */
    readonly volume: PageLocator;
    readonly loading: PageLocator;
    readonly resume: PageLocator;
    readonly video: PageLocator;
    private readonly audioMenu: PageLocator;

    constructor(private readonly driver: PageDriver) {
        const { root, actions } = driver;
        this.video = root.getByTestId('video-player:video');
        this.audioMenu = actions.getByTitle(root, 'Audio track', { exact: true });
        this.audio = root.getByRole('combobox', { name: 'Audio track', exact: true });
        this.speed = root.getByRole('combobox', { name: 'Playback speed', exact: true });
        this.position = root.getByRole('slider', { name: 'Playback position', exact: true });
        this.volume = root.getByRole('slider', { name: 'Volume', exact: true });
        this.loading = root.getByRole('status');
        this.resume = this.button('Resume playback');
    }

    button(name: string) {
        return this.driver.root.getByRole('button', { name, exact: true });
    }

    async seekTo(seconds: number) {
        await this.position.fill(String(seconds));
    }

    async changeSpeed(speed: number) {
        await this.driver.actions.selectOption(this.speed, String(speed));
        await this.driver.expect.value(this.speed, String(speed));
    }

    async verifyTimelineHint(time: string) {
        const hint = this.driver.root.getByText(time, { exact: true });
        await this.position.hover();
        await this.driver.expect.visible(hint);
        await this.button('Play').hover();
        await this.driver.expect.hidden(hint);
    }

    async enterAndExitFullscreen() {
        const enter = this.button('Full screen');
        const exit = this.button('Exit full screen');
        await enter.click();
        await this.driver.expect.visible(exit);
        await exit.click();
        await this.driver.expect.visible(enter);
    }

    async showSubtitleTrack(value: string) {
        const { root, actions, expect } = this.driver;
        const menu = actions.getByTitle(root, /^(Audio & subtitles|Subtitles)$/);
        const select = root.getByRole('combobox', { name: 'Subtitles', exact: true });
        await menu.click();
        await expect.visible(select);
        await actions.selectOption(select, value);
        await expect.value(select, value);
        await actions.press(select, 'Escape');
        await expect.hidden(select);
    }

    async openAudioMenu() {
        await this.audioMenu.click();
        await this.driver.expect.visible(this.audio);
    }

    async closeAudioMenu() {
        await this.driver.actions.press(this.audio, 'Escape');
        await this.driver.expect.hidden(this.audio);
    }

    async selectAudioTrack(track: 'first' | 'last') {
        await this.openAudioMenu();
        const options = this.audio.getByRole('option');
        const value = await this.driver.actions.getAttribute(
            track === 'first' ? options.first() : options.last(),
            'value'
        );
        if (!value) {
            throw new Error('Audio option is missing its track ID');
        }
        await this.driver.actions.selectOption(this.audio, value);
        await this.driver.expect.value(this.audio, value);
        await this.closeAudioMenu();
        return Number(value);
    }

    async verifyAudioTrackCount(count: number) {
        await this.openAudioMenu();
        await this.driver.expect.count(this.audio.getByRole('option'), count);
        await this.closeAudioMenu();
    }

    async waitForPaused() {
        await this.driver.expect.visible(this.resume);
        await this.driver.expect.visible(this.button('Play'));
        await this.driver.expect.hidden(this.loading);
    }

    async waitForPlaying() {
        await this.driver.expect.visible(this.button('Pause'));
        await this.driver.expect.hidden(this.resume);
        await this.driver.expect.hidden(this.loading);
    }
}
