import { JSDOM, requestInterceptor } from 'jsdom';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import webpack from 'webpack';

import RetryChunkLoadWebpackPlugin from './index';

const origin = 'https://example.com';
const retryDelay = 20;

let dir: string;

beforeAll(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'retry-chunk-load-'));
    await writeFile(path.join(dir, 'lazy.js'), "export default 'lazy';");
    await writeFile(path.join(dir, 'index.js'), "window.load = () => import(/* webpackChunkName: 'lazy' */ './lazy');");
    const stats = await new Promise<webpack.Stats | undefined>((resolve, reject) => {
        webpack(
            {
                mode: 'production',
                context: dir,
                entry: './index.js',
                output: { path: path.join(dir, 'dist'), publicPath: `${origin}/`, chunkFilename: '[name].chunk.js' },
                plugins: [new RetryChunkLoadWebpackPlugin({ maxRetries: 3, retryDelay })],
            },
            (error, stats) => (error ? reject(error) : resolve(stats))
        );
    });
    expect(stats?.hasErrors()).toBe(false);
});

afterAll(async () => {
    await rm(dir, { recursive: true, force: true });
});

/** Runs the built app in jsdom, fails the lazy chunk's first `failures` requests and loads it */
const loadLazyChunk = async ({ failures = 0 } = {}) => {
    const requests: { url: string; time: number }[] = [];
    const dom = new JSDOM(`<script src="${origin}/main.js"></script>`, {
        url: `${origin}/`,
        runScripts: 'dangerously',
        resources: {
            interceptors: [
                requestInterceptor(async (request) => {
                    const url = new URL(request.url);
                    if (url.pathname === '/lazy.chunk.js') {
                        requests.push({ url: request.url, time: performance.now() });
                        if (requests.length <= failures) {
                            return new Response(null, { status: 503 });
                        }
                    }
                    return new Response(await readFile(path.join(dir, 'dist', url.pathname)), {
                        headers: { 'Content-Type': 'application/javascript' },
                    });
                }),
            ],
        },
    });
    await new Promise((resolve) => dom.window.addEventListener('load', resolve));
    try {
        const module = await dom.window.load();
        return { requests, result: module.default };
    } catch (error) {
        return { requests, error };
    } finally {
        dom.window.close();
    }
};

describe('RetryChunkLoadWebpackPlugin', () => {
    it('loads a chunk once when it does not fail', async () => {
        const { requests, result } = await loadLazyChunk();

        expect(result).toBe('lazy');
        expect(requests.map(({ url }) => url)).toEqual([`${origin}/lazy.chunk.js`]);
    });

    it('retries a failed chunk with a cache-busting query and a doubling delay', async () => {
        const { requests, result } = await loadLazyChunk({ failures: 3 });

        expect(result).toBe('lazy');
        expect(requests).toHaveLength(4);
        expect(requests[0].url).toBe(`${origin}/lazy.chunk.js`);
        requests.slice(1).forEach(({ url }) => expect(url).toMatch(/\/lazy\.chunk\.js\?retry=\d+$/));
        const delays = requests.slice(1).map(({ time }, index) => time - requests[index].time);
        // shortcut: lower bounds only, an upper bound would flake on a busy CI runner
        delays.forEach((delay, index) => expect(delay).toBeGreaterThanOrEqual(retryDelay * 2 ** index - 5));
    });

    it('throws the ChunkLoadError once the retries are used up', async () => {
        const { requests, error } = await loadLazyChunk({ failures: 4 });

        expect(requests).toHaveLength(4);
        expect(error).toMatchObject({ name: 'ChunkLoadError' });
    });
});
