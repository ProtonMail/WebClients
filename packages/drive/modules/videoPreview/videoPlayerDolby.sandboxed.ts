import { expose, getAsset } from '../sandbox/sandboxed';
import { createAudioTranscoder } from './dolbyAudio';
import { createMediabunnyDriver } from './mediabunnyDriver';
import { openEmbeddedSubtitles } from './openSubtitles';
import { createPlayerApi } from './startPlayer';

const addConvertedAudio = createAudioTranscoder(() => getAsset('ffmpeg'));
expose(
    createPlayerApi(
        (read, size, duration) => createMediabunnyDriver(read, size, duration, addConvertedAudio),
        openEmbeddedSubtitles
    )
);
