import { createHash } from 'node:crypto';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { clearUpdateDownloads, downloadUpdate, getUpdateDownloadDir } from './download';

let userData: string;

vi.mock('electron', () => ({ app: { getPath: () => userData } }));

const CONTENT = Buffer.from('signed update package');
const SHA512 = createHash('sha512').update(CONTENT).digest('hex');
const FILE = { url: 'https://example.com/pass/windows/ProtonPass_1.2.3.msix', sha512: SHA512, version: '1.2.3' };

const getMockSession = (body: Buffer, status = 200) => {
    const fetch = vi.fn(
        async () => new Response(new Uint8Array(body), { status, headers: { 'content-length': String(body.length) } })
    );
    return { session: { fetch } as any, fetch };
};

describe('downloadUpdate', () => {
    beforeEach(async () => {
        userData = await mkdtemp(join(tmpdir(), 'pass-updater-'));
    });

    afterEach(async () => {
        vi.useRealTimers();
        await rm(userData, { recursive: true, force: true });
    });

    test('writes the verified file to the updates folder', async () => {
        const { session, fetch } = getMockSession(CONTENT);
        const onProgress = vi.fn();

        const path = await downloadUpdate(session, FILE, onProgress);

        expect(fetch).toHaveBeenCalledWith(FILE.url, { signal: expect.any(AbortSignal) });
        expect(path).toBe(join(getUpdateDownloadDir(), `${SHA512.slice(0, 16)}.msix`));
        expect(await readFile(path)).toEqual(CONTENT);
        expect(onProgress).toHaveBeenLastCalledWith(100);
    });

    test('accepts an uppercase checksum', async () => {
        const { session } = getMockSession(CONTENT);
        const path = await downloadUpdate(session, { ...FILE, sha512: SHA512.toUpperCase() }, vi.fn());
        expect(await readFile(path)).toEqual(CONTENT);
    });

    test('rejects a file that does not match the checksum and keeps nothing on disk', async () => {
        const { session } = getMockSession(Buffer.from('tampered package'));

        await expect(downloadUpdate(session, FILE, vi.fn())).rejects.toThrow(/SHA-512 mismatch/);
        expect(await readdir(getUpdateDownloadDir())).toEqual([]);
    });

    test('rejects an HTTP error', async () => {
        const { session } = getMockSession(Buffer.from('not found'), 404);

        await expect(downloadUpdate(session, FILE, vi.fn())).rejects.toThrow('HTTP 404');
        expect(await readdir(getUpdateDownloadDir())).toEqual([]);
    });

    test('keeps manifest values out of the file path', async () => {
        const { session } = getMockSession(CONTENT);
        const path = await downloadUpdate(session, { ...FILE, version: '9/../../../LaunchAgents/evil' }, vi.fn());
        expect(path).toBe(join(getUpdateDownloadDir(), `${SHA512.slice(0, 16)}.msix`));
    });

    test.each([
        ['a checksum that is not a SHA-512', { sha512: '../../evil' }, 'Invalid SHA-512 checksum'],
        ['an unknown file type', { url: 'https://example.com/evil.plist' }, 'Unsupported update file type ".plist"'],
    ])('rejects %s before downloading', async (_, override, message) => {
        const { session, fetch } = getMockSession(CONTENT);

        await expect(downloadUpdate(session, { ...FILE, ...override }, vi.fn())).rejects.toThrow(message);
        expect(fetch).not.toHaveBeenCalled();
    });

    test('aborts a download that stalls', async () => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
        const stalled = new ReadableStream({ start: (controller) => controller.enqueue(new Uint8Array(CONTENT)) });
        const fetch = vi.fn(async () => new Response(stalled));

        const download = downloadUpdate({ fetch } as any, FILE, vi.fn());
        const assertion = expect(download).rejects.toThrow('Download stalled for 60s');
        await vi.waitFor(() => expect(fetch).toHaveBeenCalled());
        await vi.advanceTimersByTimeAsync(60_000);

        await assertion;
        expect(await readdir(getUpdateDownloadDir())).toEqual([]);
    });

    test('reuses a file verified by a previous attempt', async () => {
        const first = getMockSession(CONTENT);
        const path = await downloadUpdate(first.session, FILE, vi.fn());

        const second = getMockSession(CONTENT);
        expect(await downloadUpdate(second.session, FILE, vi.fn())).toBe(path);
        expect(second.fetch).not.toHaveBeenCalled();
    });

    test('clearUpdateDownloads removes downloaded files', async () => {
        const { session } = getMockSession(CONTENT);
        await downloadUpdate(session, FILE, vi.fn());

        await clearUpdateDownloads();

        await expect(readdir(getUpdateDownloadDir())).rejects.toThrow(/ENOENT/);
    });
});
