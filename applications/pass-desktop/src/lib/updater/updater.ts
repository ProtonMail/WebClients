import { type Session, autoUpdater } from 'electron';
import { pathToFileURL } from 'node:url';

import { type FeatureFlagsResponse, PassFeature } from '@proton/pass/types/api/features';
import { UpdateErrorType, UpdateStatus } from '@proton/pass/types/desktop';
import type { Maybe, MaybeNull } from '@proton/pass/types/utils';
import noop from '@proton/utils/noop';
import { semver } from '@proton/utils/semver';

import { msix_updater } from 'proton-pass-desktop-native';

import config from '../../app/config';
import logger from '../../utils/logger';
import { isMac, isWindows } from '../../utils/platform';
import { type UpdateFile, clearUpdateDownloads, downloadUpdate } from './download';
import { categorizeUpdaterError } from './error.macos';
import { fetchMacUpdateEntry, writeLocalFeed } from './feed.macos';
import { calculateUpdateDistribution } from './helpers';
import { mockDownload } from './mock';
import { getUpdateBaseUrl, getUpdateStore, initUpdateStore, isUpdateInProgress, setUpdateStore } from './store';

const SUPPORTED_PLATFORMS = ['darwin', 'win32'];
const UPDATE_INTERVAL = 60 * 60 * 1_000; // 1h

type RemoteRelease = {
    Version: string;
    RolloutPercentage: number;
    CategoryName: 'Stable' | 'Beta';
    File?: { Url: string; Sha512CheckSum?: string }[];
};

export type RemoteManifestResponse = { Releases: RemoteRelease[] };

// Mac-only: Windows updates go through the native MSIX binding, not autoUpdater
const getFeedURL = (isBeta: boolean) => `${getUpdateBaseUrl()}${isBeta ? '/beta' : ''}/RELEASES.json`;

const getLatestRelease = async (session: Session): Promise<MaybeNull<RemoteRelease>> => {
    const { currentVersion, status: previousStatus } = getUpdateStore();

    // a re-check that finds nothing newer must not clobber an already staged update
    const idleStatus = previousStatus === UpdateStatus.UpdateReady ? UpdateStatus.UpdateReady : UpdateStatus.Idle;

    setUpdateStore({ status: UpdateStatus.Checking });

    const remoteManifestUrl = `${getUpdateBaseUrl()}/version.json`;
    const remoteManifest = await session
        .fetch(remoteManifestUrl)
        .then((r) => r.json() as Promise<RemoteManifestResponse>)
        .catch((err) => {
            logger.log(`[Update] version.json fetch failed, url=${remoteManifestUrl}`, err);
            return undefined;
        });

    if (!remoteManifest) {
        setUpdateStore({ status: UpdateStatus.Error, errorType: UpdateErrorType.ManifestUnavailable });
        return null;
    }

    // sort on semver version, filter or not 'Beta', return latest
    const latestRelease = (() => {
        if (!Array.isArray(remoteManifest.Releases)) return;
        return remoteManifest.Releases.filter((v) =>
            (getUpdateStore().beta ? ['Stable', 'Beta'] : ['Stable']).includes(v.CategoryName)
        ).sort((a, b) => semver(b.Version) - semver(a.Version))[0];
    })();

    if (!latestRelease) {
        logger.log(`[Update] No release found, url=${remoteManifestUrl}`);
        setUpdateStore({ status: UpdateStatus.Error, errorType: UpdateErrorType.ManifestInvalid });
        return null;
    }

    // no update if latest version is not newer
    if (semver(latestRelease.Version) <= semver(currentVersion)) {
        logger.log(`[Update] Latest release is not newer, current=${currentVersion}, latest=${latestRelease.Version}`);
        setUpdateStore({ status: idleStatus });
        return null;
    }

    // re-triggering Squirrel.Mac for a staged version re-downloads it and re-prompts for the helper tool
    if (previousStatus === UpdateStatus.UpdateReady && latestRelease.Version === getUpdateStore().newVersion) {
        logger.log(`[Update] Release already staged, v=${latestRelease.Version}`);
        setUpdateStore({ status: idleStatus });
        return null;
    }

    // no update if rollout % not satisfied
    const localDistributionPct = getUpdateStore().distribution;
    const remoteDistributionPct = latestRelease.RolloutPercentage || 0;
    if (remoteDistributionPct < localDistributionPct) {
        logger.log(
            `[Update] Rollout distribution short-circuit triggered, r=${remoteDistributionPct}, l=${localDistributionPct}, v=${latestRelease.Version}`
        );
        setUpdateStore({ status: idleStatus });
        return null;
    }

    // no update if PassEnableDesktopAutoUpdate disabled
    const featureFlagsUrl = `${config.API_URL}/feature/v2/frontend`;
    const featureFlags = await session
        .fetch(featureFlagsUrl)
        .then((r) => r.json())
        .then((r: FeatureFlagsResponse) => r.toggles)
        .catch(noop);

    if (!featureFlags?.some((f) => f.name === PassFeature.PassEnableDesktopAutoUpdate)) {
        logger.log('[Update] Feature flag short-circuit triggered');
        setUpdateStore({ status: idleStatus });
        return null;
    }

    setUpdateStore({ newVersion: latestRelease.Version });
    logger.log(`[Update] Check for update v=${latestRelease.Version}`);

    return latestRelease;
};

// don't attempt to update during development — stream the real artifact for progress, skip install
const mockUpdate = (session: Session, latestRelease: RemoteRelease) => {
    const file = latestRelease.File?.[0];

    if (!file?.Url || !file.Sha512CheckSum) {
        logger.log('[Update] Mock: no download URL or checksum in manifest');
        setUpdateStore({ status: UpdateStatus.Error, errorType: UpdateErrorType.ManifestInvalid });
        return;
    }

    return mockDownload(session, { url: file.Url, sha512: file.Sha512CheckSum, version: latestRelease.Version });
};

const downloadVerifiedUpdate = (session: Session, file: UpdateFile): Promise<Maybe<string>> => {
    setUpdateStore({ status: UpdateStatus.Downloading, progress: 0 });

    return downloadUpdate(session, file, (progress) => setUpdateStore({ progress })).catch((err) => {
        logger.log('[Update] Download failed', err);
        setUpdateStore({ status: UpdateStatus.Error, errorType: UpdateErrorType.DownloadFailed, progress: null });
        return undefined;
    });
};

// Download and verify the package, then call native code that will tell windows to install it
const windowsUpdate = async (session: Session, latestRelease: RemoteRelease) => {
    const file = latestRelease.File?.[0];

    if (!file?.Url || !file.Sha512CheckSum) {
        logger.log(`[Update] No url or checksum found in the latest release`);
        setUpdateStore({ status: UpdateStatus.Error, errorType: UpdateErrorType.ManifestInvalid });
        return;
    }

    const path = await downloadVerifiedUpdate(session, {
        url: file.Url,
        sha512: file.Sha512CheckSum,
        version: latestRelease.Version,
    });

    if (!path) return;

    try {
        await msix_updater.installUpdate(pathToFileURL(path).href, noop);
        setUpdateStore({ status: UpdateStatus.UpdateReady, progress: null });
    } catch (err) {
        logger.log('[Update] Windows install failed', err);
        setUpdateStore({
            status: UpdateStatus.Error,
            errorType: UpdateErrorType.InstallFailed,
            progress: null,
        });
    }
};

// Download and verify the zip, then let Electron auto updater install it from a local feed
const macUpdate = async (session: Session, latestRelease: RemoteRelease) => {
    // read the feed each time to adapt if beta settings changed
    const feedUrl = getFeedURL(getUpdateStore().beta);
    const entry = await fetchMacUpdateEntry(session, feedUrl, latestRelease.Version).catch((err) => {
        logger.log(`[Update] RELEASES.json fetch failed, url=${feedUrl}`, err);
    });

    if (!entry?.updateTo?.url || !entry.updateTo.sha512) {
        logger.log(`[Update] No url or checksum for v=${latestRelease.Version} in ${feedUrl}`);
        setUpdateStore({ status: UpdateStatus.Error, errorType: UpdateErrorType.ManifestInvalid });
        return;
    }

    const zipPath = await downloadVerifiedUpdate(session, {
        url: entry.updateTo.url,
        sha512: entry.updateTo.sha512,
        version: latestRelease.Version,
    });

    if (!zipPath) return;

    const localFeedUrl = await writeLocalFeed(entry, zipPath).catch((err) => {
        logger.log('[Update] Local feed write failed', err);
        setUpdateStore({ status: UpdateStatus.Error, errorType: UpdateErrorType.InstallFailed, progress: null });
    });

    if (!localFeedUrl) return;

    autoUpdater.setFeedURL({ url: localFeedUrl, serverType: 'json' });
    logger.log(`[Update] Set feed url ${localFeedUrl}`);

    autoUpdater.checkForUpdates();
};

export const checkForUpdates = async (session: Session): Promise<boolean> => {
    if (isUpdateInProgress()) return false;
    const latestRelease = await getLatestRelease(session);
    if (latestRelease === null) return false;
    if (getUpdateStore().mockDownload) {
        void mockUpdate(session, latestRelease);
    } else {
        if (isWindows()) void windowsUpdate(session, latestRelease);
        if (isMac()) void macUpdate(session, latestRelease);
    }
    return true;
};

export const startUpdater = (session: Session) => {
    // exit early on unsupported platforms, e.g. `linux`
    if (!SUPPORTED_PLATFORMS.includes(process?.platform)) {
        logger.log(
            `Electron's autoUpdater does not support the '${process.platform}' platform. Ref: https://www.electronjs.org/docs/latest/api/auto-updater#platform-notices`
        );
        return;
    }

    // ensure distribution is stable for the lifetime of the installation
    initUpdateStore();

    autoUpdater.on('error', (err) => {
        logger.log('[Update] An error occurred', err);
        setUpdateStore({ status: UpdateStatus.Error, errorType: categorizeUpdaterError(err), progress: null });
    });

    autoUpdater.on('checking-for-update', () => {
        logger.log('[Update] Checking for updates...');
    });

    autoUpdater.on('update-available', () => {
        logger.log('[Update] Update available; downloading...');
        setUpdateStore({ status: UpdateStatus.Downloading });
    });

    autoUpdater.on('update-downloaded', () => {
        logger.log('[Update] Update downloaded.');
        setUpdateStore({ status: UpdateStatus.UpdateReady, distribution: calculateUpdateDistribution() });
    });

    autoUpdater.on('update-not-available', () => {
        // We only run the autoUpdater when we think there is an update from version.json
        // So it's considered an error if we try and there are none
        logger.log('[Update] Update announced but not available from the feed.');
        setUpdateStore({ status: UpdateStatus.Error, errorType: UpdateErrorType.InstallFailed, progress: null });
    });

    // a downloaded update is either installed or stale after a restart: clear it before the first check
    clearUpdateDownloads()
        .catch((err) => logger.log('[Update] Failed to clear downloads', err))
        .finally(() => checkForUpdates(session).catch(noop));
    setInterval(() => checkForUpdates(session), UPDATE_INTERVAL);
};
