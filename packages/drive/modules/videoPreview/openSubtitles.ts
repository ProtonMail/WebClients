import { openMp4Subtitles } from './mp4/subtitles';
import type { MediaRangeReader } from './subtitleSource';
import { openMkvSubtitles } from './subtitles';

export async function openEmbeddedSubtitles(read: MediaRangeReader, size: number) {
    const prefix = await read(0, 4);
    if (prefix.length === 4 && new DataView(prefix.buffer, prefix.byteOffset, 4).getUint32(0) === 0x1a45dfa3) {
        return openMkvSubtitles(read, size);
    }
    return openMp4Subtitles(read, size);
}
