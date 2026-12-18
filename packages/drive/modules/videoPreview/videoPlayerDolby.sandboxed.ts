import { expose, getAsset } from '../sandbox/sandboxed';
import { createDolbyAudio } from './dolbyAudio';
import { createMediabunnyDriver } from './mediabunnyDriver';
import { openEmbeddedSubtitles } from './openSubtitles';
import { createPlayerApi } from './startPlayer';

const addDolbyAudio = createDolbyAudio(() => getAsset('ffmpeg'));
expose(
    createPlayerApi(
        (read, size, duration) => createMediabunnyDriver(read, size, duration, addDolbyAudio),
        openEmbeddedSubtitles
    )
);
