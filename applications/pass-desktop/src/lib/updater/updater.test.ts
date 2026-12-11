import { autoUpdater } from 'electron';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { type FeatureFlagsResponse, PassFeature } from '@proton/pass/types/api/features';
import { UpdateErrorType, UpdateStatus } from '@proton/pass/types/desktop';

import { msix_updater } from 'proton-pass-desktop-native';

import config from '../../app/config';
import { store } from '../../store';
import { isLinux, isMac, isProdEnv, isWindows } from '../../utils/platform';
import { userAgent } from '../user-agent';
import { type UpdateFile, downloadUpdate } from './download';
import type { MacReleasesJson } from './feed.macos';
import { UPDATE_SOURCE_URL, getUpdateStore, isUpdateInProgress, setUpdateStore } from './store';
import type { RemoteManifestResponse } from './updater';
import { checkForUpdates } from './updater';

vi.mock('electron', () => ({
    app: { isPackaged: true, isReady: () => true },
    autoUpdater: { setFeedURL: vi.fn(), on: vi.fn(), checkForUpdates: vi.fn() },
}));

vi.mock('../../utils/logger', () => {
    const noop = () => {};
    return { default: { log: noop, debug: noop, info: noop, warn: noop, error: noop } };
});

vi.mock('../../store', () => {
    const data = new Map<string, unknown>();
    return {
        store: {
            get: (key: string) => data.get(key),
            set: (key: string, value: unknown) => {
                data.set(key, value);
            },
            delete: (key: string) => {
                data.delete(key);
            },
            clear: () => data.clear(),
            onDidChange: () => () => {},
        },
    };
});

vi.mock('../env', () => ({ ARCH: 'universal' }));

vi.mock('../../utils/platform', () => ({
    isMac: vi.fn(() => false),
    isWindows: vi.fn(() => false),
    isLinux: vi.fn(() => false),
    isProdEnv: vi.fn(() => true),
}));

vi.mock('proton-pass-desktop-native', () => ({
    msix_updater: { installUpdate: vi.fn() },
}));

let updatesDir: string;

vi.mock('./download', () => ({
    downloadUpdate: vi.fn(async (_: unknown, file: UpdateFile) =>
        join(updatesDir, `${file.version}${extname(new URL(file.url).pathname)}`)
    ),
    clearUpdateDownloads: vi.fn(async () => {}),
    getUpdateDownloadDir: () => updatesDir,
}));

const MSIX_URL = 'https://example.com/pass/windows/ProtonPass_1.1.0.msix';
const MSIX_SHA512 = '43b5c270d3c7890e';
const MSIX_FILE = { Url: MSIX_URL, Sha512CheckSum: MSIX_SHA512 };

const ZIP_SHA512 = '9f86d081884c7d65';
const getZipUrl = (version: string) => `https://example.com/pass/macos/Proton%20Pass-darwin-universal-${version}.zip`;

let feedSha512: string | undefined;
let fetchCalls: [string, RequestInit | undefined][];

const getMacFeed = ({ Releases }: RemoteManifestResponse): MacReleasesJson => ({
    currentRelease: Releases[0]?.Version ?? '',
    releases: Releases.map(({ Version }) => ({
        version: Version,
        updateTo: { url: getZipUrl(Version), ...(feedSha512 ? { sha512: feedSha512 } : {}) },
    })),
});

const getMockSession = (version: RemoteManifestResponse, flags: FeatureFlagsResponse): any => ({
    fetch: async (url: string, init?: RequestInit) => {
        fetchCalls.push([url, init]);
        let response: any = undefined;
        if (url.endsWith('version.json')) response = version;
        if (url.endsWith('RELEASES.json')) response = getMacFeed(version);
        if (url.endsWith('feature/v2/frontend')) response = flags;
        return { json: () => response };
    },
});

const setOs = (os: 'windows' | 'macos' | 'linux') => {
    vi.mocked(isMac).mockImplementation(() => os === 'macos');
    vi.mocked(isWindows).mockImplementation(() => os === 'windows');
    vi.mocked(isLinux).mockImplementation(() => os === 'linux');
};

const check = async (versions: RemoteManifestResponse['Releases'], featureFlag = true) => {
    config.APP_VERSION = '1.0.0';

    const mockVersion: RemoteManifestResponse = { Releases: versions };
    const mockFlags: FeatureFlagsResponse = {
        Code: 200,
        toggles: featureFlag
            ? [{ name: PassFeature.PassEnableDesktopAutoUpdate, variant: { name: '', enabled: true, payload: null } }]
            : [],
    };

    const update = await checkForUpdates(getMockSession(mockVersion, mockFlags));
    if (update) await vi.waitFor(() => expect(isUpdateInProgress()).toBe(false));
    return update;
};

describe('Electron updater', () => {
    beforeAll(async () => {
        updatesDir = await mkdtemp(join(tmpdir(), 'pass-updater-'));
    });

    afterAll(async () => {
        await rm(updatesDir, { recursive: true, force: true });
    });

    beforeEach(() => {
        feedSha512 = ZIP_SHA512;
        fetchCalls = [];
        store.set('update', { beta: false, distribution: 0, status: UpdateStatus.Idle, newVersion: null });
        vi.mocked(isProdEnv).mockImplementation(() => true);
        vi.clearAllMocks();

        // Squirrel emits `update-downloaded` once the local feed is installed
        vi.mocked(autoUpdater.checkForUpdates).mockImplementation(() => {
            setUpdateStore({ status: UpdateStatus.UpdateReady });
        });

        // Default to macos version
        setOs('macos');
    });

    it('should update if there is a new one', async () => {
        const update = await check([
            {
                Version: '1.1.0',
                RolloutPercentage: 1.0,
                CategoryName: 'Stable',
                File: [],
            },
        ]);

        expect(update).toBe(true);
        expect(autoUpdater.checkForUpdates).toHaveBeenCalled();
    });

    it('should ignore if there are no new ones', async () => {
        const update = await check([
            {
                Version: '1.0.0',
                RolloutPercentage: 1.0,
                CategoryName: 'Stable',
                File: [],
            },
        ]);

        expect(update).toBe(false);
        expect(autoUpdater.checkForUpdates).not.toHaveBeenCalled();
    });

    it('should update if list is not sorted', async () => {
        const update = await check([
            {
                Version: '1.0.0',
                RolloutPercentage: 1.0,
                CategoryName: 'Stable',
                File: [],
            },
            {
                Version: '1.1.0',
                RolloutPercentage: 1.0,
                CategoryName: 'Stable',
                File: [],
            },
        ]);

        expect(update).toBe(true);
        expect(autoUpdater.checkForUpdates).toHaveBeenCalled();
    });

    it('should ignore non Stable versions by default', async () => {
        const update = await check([
            {
                Version: '1.0.0',
                RolloutPercentage: 1.0,
                CategoryName: 'Stable',
                File: [],
            },
            {
                Version: '1.1.0',
                RolloutPercentage: 1.0,
                CategoryName: 'Beta',
                File: [],
            },
        ]);

        expect(update).toBe(false);
        expect(autoUpdater.checkForUpdates).not.toHaveBeenCalled();
    });

    it('should ignore if outside rollout percentage', async () => {
        store.set('update', { distribution: 0.9 });

        const update = await check([
            {
                Version: '1.1.0',
                RolloutPercentage: 0.5,
                CategoryName: 'Stable',
                File: [],
            },
        ]);

        expect(update).toBe(false);
        expect(autoUpdater.checkForUpdates).not.toHaveBeenCalled();
    });

    it('should update if inside rollout percentage', async () => {
        store.set('update', { distribution: 0.1 });

        const update = await check([
            {
                Version: '1.1.0',
                RolloutPercentage: 0.5,
                CategoryName: 'Stable',
                File: [],
            },
        ]);

        expect(update).toBe(true);
        expect(autoUpdater.checkForUpdates).toHaveBeenCalled();
    });

    it('should update if opt in for beta and last Stable is newer', async () => {
        store.set('update', { beta: true });

        const update = await check([
            {
                Version: '1.1.0',
                RolloutPercentage: 1.0,
                CategoryName: 'Stable',
                File: [],
            },
        ]);

        expect(update).toBe(true);
        expect(autoUpdater.checkForUpdates).toHaveBeenCalled();
    });

    it('should update if opt in for beta and last Beta is newer', async () => {
        store.set('update', { beta: true });

        const update = await check([
            {
                Version: '1.1.0',
                RolloutPercentage: 1.0,
                CategoryName: 'Beta',
                File: [],
            },
        ]);

        expect(update).toBe(true);
        expect(autoUpdater.checkForUpdates).toHaveBeenCalled();
    });

    it('should ignore EarlyAccess entirely (they may be some left)', async () => {
        const update = await check([
            {
                Version: '1.1.0',
                RolloutPercentage: 1.0,
                CategoryName: 'EarlyAccess' as any,
                File: [],
            },
            {
                Version: '1.0.0',
                RolloutPercentage: 1.0,
                CategoryName: 'Stable',
                File: [],
            },
        ]);

        expect(update).toBe(false);
        expect(autoUpdater.checkForUpdates).not.toHaveBeenCalled();
    });

    it('should ignore if feature flag is off', async () => {
        const update = await check(
            [
                {
                    Version: '1.1.0',
                    RolloutPercentage: 1.0,
                    CategoryName: 'Stable',
                    File: [],
                },
            ],
            false
        );

        expect(update).toBe(false);
        expect(autoUpdater.checkForUpdates).not.toHaveBeenCalled();
    });

    it('should read the remote feed depending on the beta settings', async () => {
        const release = [{ Version: '1.1.0', RolloutPercentage: 1.0, CategoryName: 'Stable' as const, File: [] }];

        await check(release);
        expect(fetchCalls).toContainEqual([
            `${UPDATE_SOURCE_URL}/RELEASES.json`,
            { headers: { 'user-agent': userAgent() } },
        ]);

        // running in the same test to ensure it changes dynamically
        fetchCalls = [];
        store.set('update', { beta: true });

        await check(release);
        expect(fetchCalls).toContainEqual([
            `${UPDATE_SOURCE_URL}/beta/RELEASES.json`,
            { headers: { 'user-agent': userAgent() } },
        ]);
    });

    describe('macos', () => {
        const release = [{ Version: '1.1.0', RolloutPercentage: 1.0, CategoryName: 'Stable' as const, File: [] }];

        it('should install the verified zip through a local feed', async () => {
            const update = await check(release);

            expect(update).toBe(true);
            expect(downloadUpdate).toHaveBeenCalledWith(
                expect.anything(),
                { url: getZipUrl('1.1.0'), sha512: ZIP_SHA512, version: '1.1.0' },
                expect.any(Function)
            );

            const feedPath = join(updatesDir, 'RELEASES.json');
            expect(autoUpdater.setFeedURL).toHaveBeenCalledWith({
                url: pathToFileURL(feedPath).href,
                serverType: 'json',
            });
            expect(JSON.parse(await readFile(feedPath, 'utf8'))).toEqual({
                currentRelease: '1.1.0',
                releases: [
                    {
                        version: '1.1.0',
                        updateTo: { url: pathToFileURL(join(updatesDir, '1.1.0.zip')).href, sha512: ZIP_SHA512 },
                    },
                ],
            });
            expect(autoUpdater.checkForUpdates).toHaveBeenCalled();
        });

        it('should refuse a release without checksum in the feed', async () => {
            feedSha512 = undefined;

            await check(release);

            expect(downloadUpdate).not.toHaveBeenCalled();
            expect(autoUpdater.checkForUpdates).not.toHaveBeenCalled();
            expect(getUpdateStore()).toMatchObject({
                status: UpdateStatus.Error,
                errorType: UpdateErrorType.ManifestInvalid,
            });
        });

        it('should not hand the zip to Squirrel when the download or its verification fails', async () => {
            vi.mocked(downloadUpdate).mockRejectedValueOnce(new Error('SHA-512 mismatch'));

            await check(release);

            expect(autoUpdater.setFeedURL).not.toHaveBeenCalled();
            expect(autoUpdater.checkForUpdates).not.toHaveBeenCalled();
            expect(getUpdateStore()).toMatchObject({
                status: UpdateStatus.Error,
                errorType: UpdateErrorType.DownloadFailed,
            });
        });
    });

    describe('windows', () => {
        const release = (File: RemoteManifestResponse['Releases'][number]['File']) => [
            { Version: '1.1.0', RolloutPercentage: 1.0, CategoryName: 'Stable' as const, File },
        ];

        beforeEach(() => setOs('windows'));

        it('should install the verified local package with the native binding', async () => {
            const update = await check(release([MSIX_FILE]));

            expect(update).toBe(true);
            expect(autoUpdater.checkForUpdates).not.toHaveBeenCalled();
            expect(downloadUpdate).toHaveBeenCalledWith(
                expect.anything(),
                { url: MSIX_URL, sha512: MSIX_SHA512, version: '1.1.0' },
                expect.any(Function)
            );
            expect(msix_updater.installUpdate).toHaveBeenCalledWith(
                pathToFileURL(join(updatesDir, '1.1.0.msix')).href,
                expect.any(Function)
            );
            expect(getUpdateStore().status).toBe(UpdateStatus.UpdateReady);
        });

        it('should refuse a release without checksum', async () => {
            await check(release([{ Url: MSIX_URL }]));

            expect(downloadUpdate).not.toHaveBeenCalled();
            expect(msix_updater.installUpdate).not.toHaveBeenCalled();
            expect(getUpdateStore()).toMatchObject({
                status: UpdateStatus.Error,
                errorType: UpdateErrorType.ManifestInvalid,
            });
        });

        it('should not install when the download or its verification fails', async () => {
            vi.mocked(downloadUpdate).mockRejectedValueOnce(new Error('SHA-512 mismatch'));

            await check(release([MSIX_FILE]));

            expect(msix_updater.installUpdate).not.toHaveBeenCalled();
            expect(getUpdateStore()).toMatchObject({
                status: UpdateStatus.Error,
                errorType: UpdateErrorType.DownloadFailed,
            });
        });

        it('should report an install failure', async () => {
            vi.mocked(msix_updater.installUpdate).mockRejectedValueOnce(new Error('0x80073CF3'));

            await check(release([MSIX_FILE]));

            expect(getUpdateStore()).toMatchObject({
                status: UpdateStatus.Error,
                errorType: UpdateErrorType.InstallFailed,
            });
        });
    });

    describe('status updates', () => {
        it('should reset status to Idle when no update available', async () => {
            await check([{ Version: '1.0.0', RolloutPercentage: 1.0, CategoryName: 'Stable', File: [] }]);
            expect(getUpdateStore().status).toBe(UpdateStatus.Idle);
        });

        it('should reset status to Idle when outside rollout percentage', async () => {
            store.set('update', { distribution: 0.9 });
            await check([{ Version: '1.1.0', RolloutPercentage: 0.5, CategoryName: 'Stable', File: [] }]);
            expect(getUpdateStore().status).toBe(UpdateStatus.Idle);
        });

        it('should reset status to Idle when feature flag is off', async () => {
            await check([{ Version: '1.1.0', RolloutPercentage: 1.0, CategoryName: 'Stable', File: [] }], false);
            expect(getUpdateStore().status).toBe(UpdateStatus.Idle);
        });

        it('should set status to UpdateReady when update is available', async () => {
            vi.mocked(autoUpdater.checkForUpdates).mockImplementation(() => {
                setUpdateStore({ status: UpdateStatus.UpdateReady });
            });
            await check([{ Version: '1.1.0', RolloutPercentage: 1.0, CategoryName: 'Stable', File: [] }]);
            expect(getUpdateStore().status).toBe(UpdateStatus.UpdateReady);
        });

        it('should re-check and supersede a staged update when a newer one is available', async () => {
            // Download staged but not yet installed: a re-check (eg. after toggling beta) must still run
            store.set('update', { status: UpdateStatus.UpdateReady });
            vi.mocked(autoUpdater.checkForUpdates).mockImplementation(() => {
                setUpdateStore({ status: UpdateStatus.UpdateReady });
            });

            const update = await check([
                {
                    Version: '1.1.0',
                    RolloutPercentage: 1.0,
                    CategoryName: 'Stable',
                    File: [],
                },
            ]);

            expect(update).toBe(true);
            expect(autoUpdater.checkForUpdates).toHaveBeenCalled();
        });

        it('should not re-download an already staged version', async () => {
            store.set('update', { status: UpdateStatus.UpdateReady, newVersion: '1.1.0' });

            const update = await check([
                { Version: '1.1.0', RolloutPercentage: 1.0, CategoryName: 'Stable', File: [] },
            ]);

            expect(update).toBe(false);
            expect(getUpdateStore().status).toBe(UpdateStatus.UpdateReady);
            expect(getUpdateStore().newVersion).toBe('1.1.0');
            expect(autoUpdater.checkForUpdates).not.toHaveBeenCalled();
        });

        it('should download a release newer than the staged version', async () => {
            store.set('update', { status: UpdateStatus.UpdateReady, newVersion: '1.1.0' });

            const update = await check([
                { Version: '1.2.0', RolloutPercentage: 1.0, CategoryName: 'Stable', File: [] },
            ]);

            expect(update).toBe(true);
            expect(getUpdateStore().newVersion).toBe('1.2.0');
            expect(autoUpdater.checkForUpdates).toHaveBeenCalled();
        });

        it('should keep the staged update when a re-check finds nothing newer', async () => {
            store.set('update', { status: UpdateStatus.UpdateReady });

            const update = await check([
                {
                    Version: '1.0.0',
                    RolloutPercentage: 1.0,
                    CategoryName: 'Stable',
                    File: [],
                },
            ]);

            expect(update).toBe(false);
            expect(getUpdateStore().status).toBe(UpdateStatus.UpdateReady);
            expect(autoUpdater.checkForUpdates).not.toHaveBeenCalled();
        });

        it('should skip check while a download is in progress', async () => {
            store.set('update', { status: UpdateStatus.Downloading });

            const update = await check([
                {
                    Version: '1.1.0',
                    RolloutPercentage: 1.0,
                    CategoryName: 'Stable',
                    File: [],
                },
            ]);

            expect(update).toBe(false);
            expect(autoUpdater.checkForUpdates).not.toHaveBeenCalled();
        });
    });
});
