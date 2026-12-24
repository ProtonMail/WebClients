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
    private readonly settings: PageLocator;

    constructor(private readonly driver: PageDriver) {
        const { root } = driver;
        this.video = root.getByTestId('video-player:video');
        this.settings = this.button('Playback settings');
        this.audio = this.button('Audio track');
        this.speed = this.button('Playback speed');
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
        await this.settings.click();
        await this.speed.click();
        await this.button(`${speed}×`).click();
        await this.driver.actions.press(this.speed, 'Escape');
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

    private get choices() {
        return this.driver.root.getByRole('group', { name: 'Playback settings' }).getByRole('button');
    }

    async showSubtitleTrack(value: string) {
        await this.settings.click();
        const subtitles = this.button('Subtitles');
        await subtitles.click();
        await this.choices.nth(value === '' ? 1 : Number(value) + 2).click();
        await this.driver.actions.press(subtitles, 'Escape');
        await this.driver.expect.hidden(subtitles);
    }

    async openAudioMenu() {
        await this.settings.click();
        await this.driver.expect.visible(this.audio);
    }

    async closeAudioMenu() {
        await this.driver.actions.press(this.audio, 'Escape');
        await this.driver.expect.hidden(this.audio);
    }

    async selectAudioTrack(track: 'first' | 'last') {
        await this.openAudioMenu();
        await this.audio.click();
        const item = track === 'first' ? this.choices.nth(1) : this.choices.last();
        const value = await this.driver.actions.getAttribute(item, 'value');
        if (!value) {
            throw new Error('Audio option is missing its track ID');
        }
        await item.click();
        await this.closeAudioMenu();
        return Number(value);
    }

    async verifyAudioTrackCount(count: number) {
        await this.openAudioMenu();
        await this.audio.click();
        await this.driver.expect.count(this.choices, count + 1);
        await this.audio.click();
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
