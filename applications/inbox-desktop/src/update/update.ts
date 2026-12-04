import { DESKTOP_PLATFORMS, MAIL_APP_NAME, RELEASE_CATEGORIES } from "@proton/shared/lib/constants";
import { DesktopVersion, VersionFile, VersionFileSchema } from "@proton/desktop/DesktopVersion";
import { app, autoUpdater, dialog } from "electron";
import { c } from "ttag";
import pkg from "../../package.json";
import { getSettings } from "../store/settingsStore";
import { semver } from "../utils/external/packages/pass/utils/string/semver";
import { FeatureFlag } from "../utils/flags/flags";
import { getFeatureFlagManager } from "../utils/flags/manager";
import { getOSVersion, getPlatform, isMacMockable, isSnap } from "../utils/helpers";
import { verifyDownloadCertificate } from "../utils/keyPinning";
import { updateLogger } from "../utils/log";
import { quitTracker } from "../utils/log/quitTracker";
import { isNetworkError } from "../utils/netErrors";
import { sentryReport } from "../utils/sentryReport";
import { updateSession } from "../utils/electronSession/partitions";
import * as updateUtils from "./utils";
import os from "node:os";
import { getPlatformFeed } from "./platform";

type LocalDesktopVersion = {
    Version: DesktopVersion["Version"];
    RolloutProportion: DesktopVersion["RolloutProportion"];
    CategoryName: DesktopVersion["CategoryName"];
};

export let updateDownloaded = false;
export let cachedLatestVersion: DesktopVersion | null = null;

/**
 * Checks the available version immediately and repeat check every
 * `updateInverval`. If there is a valid (channel, rollout) version to update
 * it will trigger the update.
 */
export function initializeUpdateChecks() {
    if (!app.isPackaged) {
        updateLogger.info("Skipping update check initialization. App is not packaged.");
        return;
    }

    if (isSnap) {
        updateLogger.info("Skipping update check initialization. Running as Snap.");
        return;
    }

    updateLogger.info("Initialization of update checks.");

    // Report after 3 non-network errors to avoid spam on persistent network issues.
    // Resets on successful download or when no update is available (updater is healthy).
    const AUTO_UPDATER_ERROR_THRESHOLD = 3;
    let nonNetworkAutoUpdaterErrors = 0;

    autoUpdater.on("checking-for-update", () => {
        updateLogger.log("Checking for new update");
        updateLogger.log("autoUpdater feedURL: " + autoUpdater.getFeedURL());
    });

    autoUpdater.on("error", (error) => {
        if (isNetworkError(error)) {
            updateLogger.warn("autoUpdater network error (not reported):", error.message);
            return;
        }

        updateLogger.error("autoUpdater error:", error);
        nonNetworkAutoUpdaterErrors++;

        if (nonNetworkAutoUpdaterErrors === AUTO_UPDATER_ERROR_THRESHOLD) {
            sentryReport.reportMessage("autoUpdater error repeated", {
                error: error,
                level: "error",
                extras: { nonNetworkErrors: nonNetworkAutoUpdaterErrors },
            });
        }
    });

    autoUpdater.on("update-not-available", () => {
        nonNetworkAutoUpdaterErrors = 0;
    });

    autoUpdater.on("update-downloaded", async () => {
        nonNetworkAutoUpdaterErrors = 0;
        updateDownloaded = true;
        updateLogger.info("Update downloaded, showing prompt.");

        const { t } = c("Update prompt");
        const { response } = await dialog.showMessageBox({
            type: "info",
            buttons: [t`Restart`, t`Later`],
            title: t`${MAIL_APP_NAME} update`,
            message: "",
            detail: t`A new version of ${MAIL_APP_NAME} has been downloaded. Restart the application to apply the updates.`,
        });

        if (response === 0) {
            updateLogger.info("Restarting to apply update.");
            quitTracker.setReason("quit-and-install");
            autoUpdater.quitAndInstall();
            setTimeout(() => {
                updateLogger.warn("quitAndInstall did not exit the process in time, forcing exit.");
                quitTracker.setReason("quit-and-install-forced");
                app.exit(0);
            }, 2000);
        } else {
            updateLogger.info("Skipping restart, update will be applied later.");
        }
    });

    autoUpdater.on("before-quit-for-update", () => {
        updateDownloaded = true;
    });

    updateSession().setCertificateVerifyProc(verifyDownloadCertificate);

    checkForValidUpdates().catch((error) => updateLogger.error("Version check failed:", error));
    scheduleNextCheck();
}

function setAutoUpdaterFeed(feedURL: string): void {
    const options: Electron.FeedURLOptions = {
        url: feedURL,
        serverType: "default",
    };

    if (getPlatform() === DESKTOP_PLATFORMS.MACOS) {
        options.url += "/RELEASES.json";
        options.serverType = "json";
    }

    const userAgent = `${pkg.name}/${pkg.version} (${os.platform()}:${os.arch()})`;

    const headers = { "User-Agent": userAgent };
    options.headers = headers;

    autoUpdater.setFeedURL(options);
}

async function checkForValidUpdates() {
    if (updateDownloaded) {
        updateLogger.info("Update already downloaded, skipping check.");
        return;
    }

    updateLogger.info("Checking for new valid version.");

    const platform = getPlatform();
    const settings = getSettings();
    const local: LocalDesktopVersion = {
        Version: app.getVersion(),
        RolloutProportion: settings.rolloutProportion ?? 1,
        CategoryName: settings.releaseCategory ?? RELEASE_CATEGORIES.STABLE,
    };

    const availableVersions = await getAvailableVersions(platform);
    if (!availableVersions) {
        return;
    }

    const ffManager = getFeatureFlagManager();

    const newUpdate = getNewUpdate(
        local,
        availableVersions,
        ffManager.isEnabled(FeatureFlag.ELECTRON_OS_VERSION_UPDATE_CONSTRAINTS_DISABLED),
    );
    cachedLatestVersion = newUpdate ?? null;

    if (!newUpdate) {
        updateLogger.info("No updates found!");
        return;
    }

    updateLogger.info("New valid update found! new:", newUpdate, "local:", local);

    const platformFeed = getPlatformFeed(newUpdate.Version, platform);
    if (!platformFeed) {
        return;
    }

    setAutoUpdaterFeed(platformFeed);
    autoUpdater.checkForUpdates();

    if (platform === DESKTOP_PLATFORMS.WINDOWS) {
        void logWindowsUpdatePackageURL(platformFeed);
    }
}

async function logWindowsUpdatePackageURL(feedURL: string) {
    try {
        const response = await updateSession().fetch(`${feedURL}/RELEASES`, { cache: "no-cache" });
        if (!response.ok) {
            updateLogger.warn("Could not fetch Windows RELEASES, status:", response.status);
            return;
        }

        updateLogger.info("Windows RELEASES entry:", (await response.text()).trim());
    } catch (error) {
        updateLogger.warn("Could not fetch Windows RELEASES:", error);
    }
}

/**
 * Check whether there is a new update available to install.
 * @param local {LocalDesktopVersion} current installed version
 * @param unorderedAvailableVersions {VersionFile} all available versions
 * @param electronAndOSVersionConstraintsDisabled {boolean} specific electron or OS guards disabled
 * @returns {DesktopVersion|undefined} the new Desktop Version
 */
function getNewUpdate(
    local: LocalDesktopVersion,
    unorderedAvailableVersions: VersionFile,
    electronAndOSVersionConstraintsDisabled: boolean = false,
): DesktopVersion | undefined {
    const availableVersions = {
        Releases: unorderedAvailableVersions.Releases.sort((a: DesktopVersion, b: DesktopVersion) =>
            Math.sign(semver(b.Version) - semver(a.Version)),
        ),
    };

    return ((): DesktopVersion | undefined =>
        availableVersions.Releases.find((candidate: DesktopVersion) => {
            if (!isANewerThanB(candidate.Version, local.Version)) {
                logUpdateCase(local, candidate, "Skipping update candidate: not a newer version");
                return false;
            }

            if (!updateUtils.isReleaseCategorySatisfied(local.CategoryName, candidate.CategoryName)) {
                logUpdateCase(local, candidate, "Skipping update candidate: Release category not eligible");
                return false;
            }

            if (!electronAndOSVersionConstraintsDisabled) {
                if (candidate.MinimumAppVersion && !isANewerOrEqualToB(local.Version, candidate.MinimumAppVersion)) {
                    logUpdateCase(
                        local,
                        candidate,
                        "Skipping update: current version does not satisfy minimum version requirements.",
                    );
                    return false;
                }

                // OS constraints are only enabled on macOS.
                if (candidate.MinimumOsVersion && isMacMockable()) {
                    const osVersion = getOSVersion();
                    if (!osVersion) {
                        logUpdateCase(
                            local,
                            candidate,
                            `Skipping update: minimum OS version is specified but could not determine host OS version ${osVersion}`,
                        );
                        return false;
                    }

                    if (!isANewerOrEqualToB(osVersion, candidate.MinimumOsVersion)) {
                        logUpdateCase(
                            local,
                            candidate,
                            "Skipping update: current OS version does not satisfy minimum OS version requirements.",
                        );
                        return false;
                    }
                }
            }

            if (
                updateUtils.shouldCheckRolloutProportion(local.CategoryName, candidate.CategoryName) &&
                local.RolloutProportion > candidate.RolloutProportion
            ) {
                updateLogger.info(
                    "Skipping update: a newer version is available",
                    JSON.stringify(candidate),
                    `but rollout is low, local:${local.RolloutProportion * 100}%`,
                );
                return false;
            }

            return true;
        }))();
}

/**
 *  scheduleNextCheck sets a timeout for when to check the next valid update.
 */
function scheduleNextCheck(): void {
    const delay = pkg.config.updateInterval + updateUtils.getVersionManifestFetchJitterMs();
    setTimeout(async () => {
        try {
            await checkForValidUpdates();
        } catch (error) {
            updateLogger.error("Version check failed:", error);
        }
        scheduleNextCheck();
    }, delay);
}

function getVersionURL(platform: DESKTOP_PLATFORMS) {
    return `https://proton.me/download/mail/${platform}/version.json`;
}

function isANewerThanB(a: string, b: string): boolean {
    return semver(a) > semver(b);
}

function isANewerOrEqualToB(a: string, b: string): boolean {
    return semver(a) >= semver(b);
}

// Update checks occur every hour, this is a pessimistic case to avoid spamming sentry.
const VERSION_FETCH_FAILURE_THRESHOLD = 5;
let totalVersionFetchFailures = 0;

async function getAvailableVersions(platform: DESKTOP_PLATFORMS): Promise<VersionFile | undefined> {
    try {
        const response = await updateSession().fetch(getVersionURL(platform), { cache: "no-cache" });
        const json = await response.json();
        const result = VersionFileSchema.parse(json);
        return result;
    } catch (error) {
        const asError = error instanceof Error ? error : new Error(String(error));
        if (isNetworkError(asError)) {
            updateLogger.warn("Version fetch failed (network):", asError.message);
            return undefined;
        }

        updateLogger.warn("Check update: failed to get available versions:", error);
        totalVersionFetchFailures++;

        if (totalVersionFetchFailures === VERSION_FETCH_FAILURE_THRESHOLD) {
            sentryReport.reportMessage("version fetch failed repeatedly", {
                level: "warning",
                error: asError,
                extras: { totalFailures: totalVersionFetchFailures },
            });
        }

        return undefined;
    }
}

function logUpdateCase(localVersion: LocalDesktopVersion, remoteVersion: DesktopVersion, debugInfo: string) {
    updateLogger.info(debugInfo, "Local:", JSON.stringify(localVersion), "Remote:", JSON.stringify(remoteVersion));
}

export const getNewUpdateTestOnly = getNewUpdate;
export const releaseListSchemaTestOnly = VersionFileSchema;
export const getAvailableVersionsTestOnly = getAvailableVersions;
export const resetVersionFetchCounterTestOnly = () => {
    totalVersionFetchFailures = 0;
};
