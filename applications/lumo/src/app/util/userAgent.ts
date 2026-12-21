import { isLumoNativeMobileApp } from '@proton/lumo-usage/nativeMobileApp';

export const canShowWebComposer = (nativeComposerEnabled: boolean): boolean => {
    // Flag OFF: always show the web composer, even if the native composer is available
    if (!nativeComposerEnabled) {
        return true;
    }

    const userAgent = navigator.userAgent;
    // Flag ON: hide the web composer if the native app meets the version criteria
    const appInfo = getNativeAppInfo();
    if (appInfo) {
        let targetVersion: string | null = null;
        const { version, platform } = appInfo;

        if (platform === 'ios') {
            // Older iPad binaries intentionally use the web composer.
            targetVersion = userAgent.includes('iPadOS') ? '2.2.0' : '1.4.0';
        } else if (platform === 'android') {
            targetVersion = '1.4.0';
        }

        if (targetVersion && !isNativeVersionOlderThan(version, targetVersion)) {
            return false;
        }
    }

    return true;
};

export const canUseNativeAuth = (): boolean => {
    const appInfo = getNativeAppInfo();
    if (appInfo) {
        const { version, platform } = appInfo;
        let targetVersion: string | null = null;

        // On iOS 2.1.0 shipped a broken native account flow (fixed natively in 2.1.1),
        // so iOS requires 2.1.1 and older versions fall back to the web sign in / sign up flow.
        // iPad runs the same binary as iPhone, so it shares the iOS target version.
        if (platform === 'ios') {
            targetVersion = '2.1.1';
        } else if (platform === 'android') {
            targetVersion = '2.1.0';
        }

        return targetVersion !== null && !isNativeVersionOlderThan(version, targetVersion);
    }

    return false;
};

/**
 * The native-auth feature flags, one per platform, so Android and iOS can be rolled out
 * independently. Read from `useLumoFlags()` in components, or off the Unleash client in bootstrap.
 */
export interface NativeAuthFlags {
    android: boolean;
    ios: boolean;
}

/**
 * Picks the native-auth flag that applies to the platform we are actually running on.
 *
 * Off outside the native app, and off on an unrecognised platform: neither flag covers it, and
 * native auth cannot work there anyway.
 */
export const isNativeAuthFlagEnabled = ({ android, ios }: NativeAuthFlags): boolean => {
    const appInfo = getNativeAppInfo();
    if (appInfo) {
        const { platform } = appInfo;
        if (platform === 'ios') {
            return ios;
        } else if (platform === 'android') {
            return android;
        } else {
            return false;
        }
    }

    return false;
};

/**
 * Returns true if the native app supports edit mode via the native composer (>= 1.5.0).
 * Older versions fall back to web-side editing.
 */
export const canUseNativeEditMode = (): boolean => {
    const appInfo = getNativeAppInfo();
    if (!appInfo) return false;
    return !isNativeVersionOlderThan(appInfo.version, '1.5.0');
};

export const canUseNewModel = (): boolean => {
    const appInfo = getNativeAppInfo();
    if (appInfo) {
        let targetVersion: string | null = null;
        const { version, platform } = appInfo;

        if (platform === 'ios') {
            targetVersion = '2.0.5';
        } else if (platform === 'android') {
            targetVersion = '2.0.6';
        }

        return targetVersion !== null && !isNativeVersionOlderThan(version, targetVersion);
    }

    return true;
};

export const canUsePreviewModel = (): boolean => {
    const appInfo = getNativeAppInfo();
    if (appInfo) {
        let targetVersion: string | null = null;
        const { version, platform } = appInfo;

        if (platform === 'ios') {
            targetVersion = '2.2.0';
        } else if (platform === 'android') {
            targetVersion = '2.2.0';
        }

        return targetVersion !== null && !isNativeVersionOlderThan(version, targetVersion);
    }

    return true;
};

/**
 * Returns true if the native app understands `State.sidebar` and can lay its composer out
 * around the sidebar. Older clients would render a full-width composer over an expanded
 * sidebar, so they keep the previous behavior (composer only when the sidebar is collapsed).
 *
 * iOS 2.2.0 adds native sidebar layout on iPhone, iPad, and Duo.
 */
export const canUseNativeSidebarLayout = (): boolean => {
    const appInfo = getNativeAppInfo();
    if (!appInfo) {
        return false;
    }

    const targetVersion = appInfo.platform === 'android' ? '2.0.4' : appInfo.platform === 'ios' ? '2.2.0' : null;

    return targetVersion !== null && !isNativeVersionOlderThan(appInfo.version, targetVersion);
};

/** iOS 2.2.0 also consumes the measured space occupied by docked right panels. */
export const canUseNativeRightPanelLayout = (): boolean =>
    getNativeAppInfo()?.platform === 'ios' && canUseNativeSidebarLayout();

/**
 * Skills replaces the legacy Custom Lumos picker from these mobile releases onward.
 * Keep both bridge paths until older clients are no longer supported.
 */
export const canUseNativeSkills = (): boolean => {
    const appInfo = getNativeAppInfo();
    if (!appInfo) return false;
    const targetVersion = appInfo.platform === 'android' ? '2.2.0' : appInfo.platform === 'ios' ? '2.2.0' : null;
    return targetVersion !== null && !isNativeVersionOlderThan(appInfo.version, targetVersion);
};

/**
 * Extracts the native mobile app version from the User-Agent string
 * Expected format: ProtonLumo/VERSION (Platform details)
 *
 * Examples:
 * - "ProtonLumo/1.2.5 (iOS/26.0.1; iPhone 17)" → "1.2.5"
 * - "ProtonLumo/1.2.14-gms (Android 16; Google sdk_gphone64_arm64)" → "1.2.14-gms"
 *
 * @returns The version string or null if not found
 */
const getNativeAppVersion = (): string | null => {
    const userAgent = navigator.userAgent;

    // Match ProtonLumo/ followed by version string until space or (
    const match = userAgent.match(/ProtonLumo\/([^\s(]+)/);

    return match ? match[1] : null;
};

/**
 * Checks if the app is running in a native mobile web view
 * by checking for ProtonLumo in the User-Agent
 */
export const isNativeMobileApp = (): boolean => isLumoNativeMobileApp();

/**
 * Gets the full native app info including platform
 * @returns Object with version and platform info, or null
 */
export const getNativeAppInfo = (): {
    version: string;
    platform: 'ios' | 'android' | 'unknown';
} | null => {
    const version = getNativeAppVersion();
    if (!version) return null;

    const userAgent = navigator.userAgent;

    let platform: 'ios' | 'android' | 'unknown';

    // Matches both UA generations: `(iOS/18.0; iPhone)` up to 2.1.0 and `(iOS 18.0; Apple
    // iPhone17,1)` from the shared-builder UA onwards. 'iPadOS' does not contain the substring
    // 'iOS', hence its own check; Android device segments never contain either.
    if (userAgent.includes('iOS') || userAgent.includes('iPadOS')) {
        platform = 'ios';
    } else if (userAgent.includes('Android')) {
        platform = 'android';
    } else {
        platform = 'unknown';
    }

    return { version, platform };
};

/**
 * Compares two version strings. Returns true (i.e. "older / unsafe") when the
 * input cannot be parsed — feature gates that wrap this with `!` must read as
 * fail-closed when the native UA is malformed.
 *
 */
const isNativeVersionOlderThan = (version: string | null, targetVersion: string): boolean => {
    if (!version) return true;

    const currentMatch = version.match(/^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/);
    const targetMatch = targetVersion.match(/^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/);
    if (!currentMatch || !targetMatch) return true;

    const currentParts = [Number(currentMatch[1]), Number(currentMatch[2]), Number(currentMatch[3])];
    const targetParts = [Number(targetMatch[1]), Number(targetMatch[2]), Number(targetMatch[3])];

    for (let i = 0; i < 3; i++) {
        if (currentParts[i] < targetParts[i]) return true;
        if (currentParts[i] > targetParts[i]) return false;
    }

    return false; // Versions are equal
};
