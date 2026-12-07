export enum FeatureFlag {
    APPVERSION_EXTENSION_DISABLED = "InboxDesktopAppVersionExtensionDisabled",
    ELECTRON_OS_VERSION_UPDATE_CONSTRAINTS_DISABLED = "InboxDesktopElectronAndOsVersionUpdateConstraintsDisabled",
    LOADER_STUCK_STATE_RECOVERY_DISABLED = "InboxDesktopLoaderStuckStateRecoveryDisabled",
    APP_SESSION_CACHE_DISABLED = "InboxDesktopAppSessionCacheDisabled",
    CALENDAR_OLD_GEN_DISABLED = "InboxDesktopCalendarOldGenDisabled",
    NOTIFICATION_ON_DOWNLOAD_FINISH = "InboxDesktopNotificationOnDownloadFinish",

    // Only used for testing.
    INDA_TEST_FLAG_1 = "inda-test-flag-1",
    INDA_TEST_FLAG_2 = "inda-test-flag-2",
}
