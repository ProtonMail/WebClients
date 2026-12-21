import { AudioSampleSource, BlobSource, EncodedPacketSink, Input, MATROSKA, QUALITY_HIGH } from 'mediabunny';
import { expect, it, vi } from 'vitest';

import { VideoPlayer } from '../testing/pageObjects';
import { createVitestBrowserPageDriver, saveScreenshot } from '../testing/vitestBrowserPageDriver';
import { loadTestFfmpeg, mountTestVideo } from './VideoPlayer.setup';
import { downmixToStereo, transcodeAudioPackets } from './dolbyAudio';
import { dolbyChannel } from './ffmpeg/channelLayout';
import { createFfmpegDecoderFactory } from './ffmpeg/decoder';

function disableNativeSurround() {
    const mediaSource = window.MediaSource ?? window.ManagedMediaSource;
    if (!mediaSource) {
        throw new Error('The test requires MediaSource');
    }
    const supports = mediaSource.isTypeSupported.bind(mediaSource);
    // Force the conversion path even on a browser that can play native surround audio.
    return vi
        .spyOn(mediaSource, 'isTypeSupported')
        .mockImplementation(
            (mime) => !mime.includes('ac-3') && !mime.includes('ec-3') && !mime.includes('dts') && supports(mime)
        );
}

it.each(['dts-5.1.mkv', 'ac3-srt-ass.mkv', 'eac3-5.1.mkv', 'eac3-5.1.mp4'])(
    'plays converted audio from %s',
    async (fixture) => {
        const nativeSurround = disableNativeSurround();
        const driver = createVitestBrowserPageDriver();
        const player = new VideoPlayer(driver);
        const media = await mountTestVideo({ fixture });
        try {
            const video = media.video as HTMLVideoElement & {
                webkitAudioDecodedByteCount?: number;
                mozHasAudio?: boolean;
                audioTracks?: { length: number };
            };
            const hasAudio = () =>
                (video.webkitAudioDecodedByteCount ?? 0) > 0 ||
                video.mozHasAudio === true ||
                (video.audioTracks?.length ?? 0) > 0;
            await player.waitForPaused();
            await player.resume.click();
            await player.waitForPlaying();
            await expect.poll(hasAudio).toBe(true);
            await player.button('Pause').click();
            await player.waitForPaused();
            await player.seekTo(1.3);
            await expect.poll(() => video.currentTime).toBeCloseTo(1.3, 1);
            // This fixture has two Dolby tracks, so it also covers switching between converted tracks.
            if (fixture === 'eac3-5.1.mkv') {
                const second = await player.selectAudioTrack('last');
                await player.waitForPaused();
                expect(media.audioId).toBe(second);
                await player.openAudioMenu();
                await saveScreenshot('proton-stream-dolby-tracks');
                await player.closeAudioMenu();
            }
            await player.resume.click();
            await expect.poll(() => video.currentTime > 1.4 && hasAudio()).toBe(true);
            expect(media.failures).toEqual([]);
        } finally {
            media.close();
            nativeSurround.mockRestore();
        }
    }
);

it.each(['dts-5.1.mkv', 'eac3-5.1.mkv'])('requests the conversion player before attaching %s', async (fixture) => {
    const nativeSurround = disableNativeSurround();
    const media = await mountTestVideo({ fixture, dolby: false });
    try {
        await expect.poll(() => media.failures).toEqual(['needs_dolby']);
        expect(media.video.readyState).toBe(0);
    } finally {
        media.close();
        nativeSurround.mockRestore();
    }
});

it('bounds discontinuities before the audio encoder can fill them with silence', async () => {
    const file = await (await fetch(new URL('./fixtures/eac3-5.1.mkv', import.meta.url))).blob();
    const input = new Input({ source: new BlobSource(file), formats: [MATROSKA] });
    try {
        const [track] = await input.getAudioTracks();
        const frame = await new EncodedPacketSink(track).getFirstPacket();
        if (!frame) {
            throw new Error('The fixture must contain Dolby audio');
        }
        async function* packets(packet: NonNullable<typeof frame>) {
            yield packet;
            yield packet.clone({ timestamp: 3600 });
        }
        const source = new AudioSampleSource({ codec: 'opus', bitrate: QUALITY_HIGH });
        const add = vi.spyOn(source, 'add').mockResolvedValue();
        await expect(
            transcodeAudioPackets(
                packets(frame),
                source,
                48000,
                7200,
                new AbortController().signal,
                createFfmpegDecoderFactory(loadTestFfmpeg)
            )
        ).rejects.toThrow('Invalid audio timeline');
        expect(add).toHaveBeenCalledOnce();
    } finally {
        input.dispose();
    }
});

it('decodes multiple complete frames in one Dolby packet', async () => {
    const file = await (await fetch(new URL('./fixtures/eac3-5.1.mkv', import.meta.url))).blob();
    const input = new Input({ source: new BlobSource(file), formats: [MATROSKA] });
    const createDecoder = createFfmpegDecoderFactory(loadTestFfmpeg);
    const decoder = await createDecoder();
    const combinedDecoder = await createDecoder();
    try {
        const [track] = await input.getAudioTracks();
        const sink = new EncodedPacketSink(track);
        const first = await sink.getFirstPacket();
        const second = first && (await sink.getNextPacket(first));
        if (!first || !second) {
            throw new Error('The fixture must contain at least two Dolby packets');
        }
        const a = decoder.decode(first.data);
        const b = decoder.decode(second.data);
        const packet = new Uint8Array(first.data.length + second.data.length);
        packet.set(first.data);
        packet.set(second.data, first.data.length);
        const combined = combinedDecoder.decode(packet);
        if (!a || !b || !combined) {
            throw new Error('The decoder must produce audio for both packets');
        }
        expect(a.channelData).toHaveLength(6);
        expect(b.channelData).toHaveLength(6);
        expect(combined.sampleRate).toBe(48000);
        expect(combined.channelData.map((channel) => channel.length)).toEqual(Array(6).fill(3072));
        for (const [index, channel] of combined.channelData.entries()) {
            expect([...channel]).toEqual([...a.channelData[index], ...b.channelData[index]]);
        }
    } finally {
        input.dispose();
        decoder.free();
        combinedDecoder.free();
    }
});

it('decodes and centers mono AC-3 with a separate LFE channel', async () => {
    const response = await fetch(new URL('./fixtures/ac3-mono-lfe.ac3', import.meta.url));
    const decoder = await createFfmpegDecoderFactory(loadTestFfmpeg)();
    try {
        const decoded = decoder.decode(new Uint8Array(await response.arrayBuffer()));
        if (!decoded) {
            throw new Error('The fixture must contain Dolby audio');
        }
        expect(decoded.channelMask).toBe(dolbyChannel.frontCenter | dolbyChannel.lfe);
        const [center, lfe] = decoded.channelData;
        expect(center.some((sample) => Math.abs(sample) > 0.1)).toBe(true);
        expect(lfe.some((sample) => Math.abs(sample) > 0.1)).toBe(true);
        const stereo = downmixToStereo(decoded.channelData, decoded.channelMask);
        expect(stereo).toEqual(
            Float32Array.from({ length: center.length * 2 }, (_, index) => center[index % center.length])
        );
    } finally {
        decoder.free();
    }
});
