import { expose } from '../sandbox/sandboxed';
import { createPlayerApi } from './startPlayer';

const api = createPlayerApi();
export type PlayerApi = typeof api;
expose(api);
