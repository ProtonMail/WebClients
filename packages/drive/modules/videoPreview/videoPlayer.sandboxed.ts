import { expose } from '../sandbox/sandboxed';
import { createMediabunnyDriver } from './mediabunnyDriver';
import { openEmbeddedSubtitles } from './openSubtitles';
import { createPlayerApi } from './startPlayer';

const api = createPlayerApi(createMediabunnyDriver, openEmbeddedSubtitles);
export type PlayerApi = typeof api;
expose(api);
