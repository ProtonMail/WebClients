import { Notification, Event, app, BrowserWindow } from "electron";
import { handleIPCCalls } from "./ipc/main";
import { handleWinNotification } from "./ipc/notification";
import { moveUninstaller } from "./macos/uninstall";
import { saveAppID } from "./store/idStore";
import { getSettings, updateSettings } from "./store/settingsStore";
import { performStoreMigrations } from "./store/storeMigrations";
import { initializeUpdateChecks, updateDownloaded } from "./update/update";
import { isMac } from "./utils/helpers";
import { urlOverrideError } from "./utils/view/dialogs";
import { bringWindowToFront } from "./utils/view/viewManagement";
import { startup } from "./startup";
import { getCurrentViewID, getMainWindow, getWebContentsViewName } from "./utils/view/viewState";
import { handleSquirrelEvents } from "./windows/squirrel";
import pkg from "../package.json";
import { getTheme, updateNativeTheme } from "./utils/themes";
import { isWindowValid } from "./utils/view/windowUtils";
import { handleWebContents } from "./utils/view/webContents";
import { initializeLog, mainLogger } from "./utils/log";
import { connectNetLogger } from "./utils/electronSession/netLogger";
import { handleStartupMailto, handleAppReadyMailto } from "./utils/protocol/mailto";
import { handleDeepLink, handleStartupDeepLink } from "./utils/protocol/deep_links";
import { checkDefaultProtocols } from "./utils/protocol/default";
import { initializeSentry } from "./utils/sentry";
import { setRequestPermission, extendAppVersionHeader, hideSaveDialogTagField } from "./utils/electronSession/session";
import { captureTopLevelRejection, captureUncaughtErrors } from "./utils/log/captureUncaughtErrors";
import { logInitialAppInfo, logPostReadyInfo } from "./utils/log/logInitialAppInfo";
import { registerSystemEventLog } from "./utils/log/appEventLog";
import metrics, { registerMetricsLogTransport } from "./utils/metrics";
import { measureRequestTime } from "./utils/log/measureRequestTime";
import { forceCalendarOldGen } from "./utils/urls/calendarOldGen";
import { initializeFeatureFlagManager } from "./utils/flags/manager";
import { handleSecondInstance } from "./utils/event-handlers/second-instance";
import { preventRemoteDebugging, registerDebugStartOptions } from "./debug/start-options";
import { registerIOStreamErrorHandlers } from "./utils/errors/io-stream";
import { profiler } from "./utils/profiler/profiler";
import { performance } from "node:perf_hooks";
import { join } from "node:path";
import fs from "node:fs";
import { quitTracker } from "./utils/log/quitTracker";
import { authStatusPoller } from "./utils/auth/authPoller";
import { enableNotInAccountMenuItems } from "./utils/menus/menuApplication";
import { enablePlatformPasskeys } from "./utils/passkeys";

(async function () {
    const PROFILER_IIFE_START = Date.now();
    const PROFILER_IIFE_START_PERF = performance.now();

    const isPlaywrightTest = process.env.PLAYWRIGHT_TEST === "true";

    // Prevent remote debugging through CDP (Chrome Dev-Tools Protocol)
    if (!isPlaywrightTest) preventRemoteDebugging();

    profiler.init(PROFILER_IIFE_START, PROFILER_IIFE_START_PERF);

    initializeLog();
    registerMetricsLogTransport();
    captureUncaughtErrors();
    registerIOStreamErrorHandlers();

    if (!isPlaywrightTest) {
        await initializeSentry();
    }
    profiler.mark("sentry-done");
    logInitialAppInfo();
    handleStartupMailto();
    handleStartupDeepLink();

    // Handle squirrel events at the very top of the application
    // WARN: We need to wait for this promise because we do not want any code to be executed
    // during the uninstall process (or any other procees that implies application restart).
    await handleSquirrelEvents();
    profiler.mark("squirrel-done");

    // Security addition
    if (!isPlaywrightTest) {
        app.enableSandbox();
    }

    // Config initialization
    saveAppID();

    //Check if the user has disabled hardware acceleration
    if (getSettings().disableHardwareAcceleration) {
        app.disableHardwareAcceleration();
    }

    // Chromium logs, one-shot, auto-disabled for next session and log is overwritten
    if (getSettings().chromiumLoggingEnabled) {
        updateSettings({ chromiumLoggingEnabled: false });
        const chromiumLogPath = join(app.getPath("logs"), "chromium.log");
        try {
            fs.unlinkSync(chromiumLogPath);
        } catch {
            // ignore (file may not exist)
        }
        app.commandLine.appendSwitch("enable-logging", "file");
        app.commandLine.appendSwitch("log-level", "1");
        app.commandLine.appendSwitch("log-file", chromiumLogPath);
    }

    // We do not want to show certificates errors to users.
    // Also, this can happen during development when running the server locally.
    app.commandLine.appendSwitch("ignore-certificate-errors");

    // Prevent GTK 2-3-4 collision on the current version of Electron. Should be re-checked when bumping to v37.
    app.commandLine.appendSwitch("gtk-version", "3");

    // Move uninstaller on macOS
    moveUninstaller();

    // Store migrations
    performStoreMigrations();
    profiler.mark("migrations-done");

    // Used to make the app run on Parallels Desktop
    // app.commandLine.appendSwitch("no-sandbox");

    // Set debugging start options (such as '--devtools')
    registerDebugStartOptions();

    app.setAppUserModelId(pkg.config.appUserModelId);

    // Adds build tag info to the about panel.
    if (isMac) {
        app.setAboutPanelOptions({
            applicationVersion: app.getVersion(),
            version: process.env.BUILD_TAG?.replace("ida-", "") ?? "dev",
        });
    }

    quitTracker.setBeforeQuitHandler(() => {
        const mainWindow = getMainWindow();

        if (!isWindowValid(mainWindow) || updateDownloaded) {
            return;
        }

        mainLogger.info("before-quit destroying main window");
        mainWindow.destroy();

        BrowserWindow.getAllWindows().forEach((window) => {
            if (!window.isDestroyed()) {
                window.destroy();
            }
        });
    });

    if (!isMac) {
        app.on("window-all-closed", () => {
            mainLogger.info("All windows closed");
            quitTracker.setReason("all-windows-closed");
            app.quit();
        });
    }

    app.on("web-contents-created", (_ev, contents) => {
        handleWebContents(contents);
    });

    if (!app.requestSingleInstanceLock()) {
        mainLogger.info("App is already running");
        quitTracker.setReason("app-already-running");
        app.quit();
        return;
    }

    // After this point we should be able to use all electron APIs safely.
    await app.whenReady();
    profiler.mark("app-ready");

    // Log additional information that can only be accessed after app ready.
    logPostReadyInfo();
    registerSystemEventLog();

    // Register shutdown signal handlers (logs)
    quitTracker.register(getWebContentsViewName);

    handleSecondInstance();
    checkDefaultProtocols();
    connectNetLogger(getWebContentsViewName);
    measureRequestTime();
    forceCalendarOldGen();
    enablePlatformPasskeys();

    initializeUpdateChecks();
    new Notification();
    handleIPCCalls();
    handleAppReadyMailto();
    handleDeepLink();
    handleWinNotification();

    // After this point the main window and views have been created
    profiler.mark("pre-view-creation");
    startup();
    metrics.initialize();

    const settings = getSettings();

    if (settings.overrideError) {
        urlOverrideError();
    }

    if (settings.theme) {
        updateNativeTheme(getTheme());
    }

    app.on("activate", () => {
        if (isMac) {
            bringWindowToFront();
            return;
        }

        if (!getMainWindow()) {
            startup();
        }
    });

    app.on("open-url", (_e: Event, url: string) => {
        mainLogger.info("Open URL event", url);

        // Bring window to focus
        bringWindowToFront();
    });

    initializeFeatureFlagManager();
    setRequestPermission();
    extendAppVersionHeader();
    hideSaveDialogTagField();
    authStatusPoller.registerCallback(enableNotInAccountMenuItems);
    authStatusPoller.start();

    if (isPlaywrightTest) {
        // We can expose a method through the global node context.
        // Playwright can interface with it via JS handles.
        // In turn this enables us to evaluate what view is presented in the main browser window on INDA.
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (globalThis as any).getCurrentViewID = getCurrentViewID;
    }
})().catch(captureTopLevelRejection);
