import type { ReactNode } from 'react';
import { Suspense, createContext, lazy, useCallback, useContext, useState } from 'react';

import { useAvailableApps } from '@proton/account/availableApps/hooks';
import ErrorBoundary from '@proton/components/containers/app/ErrorBoundary';
import type { DrivePickerModalOptions } from '@proton/drive/public/drivePickerModal';
import type { ProtonDriveClient } from '@proton/drive/sdk';
import { APPS } from '@proton/shared/lib/constants';
import { SentryMailInitiatives } from '@proton/shared/lib/helpers/sentry';
import { MailFeatureFlag } from '@proton/unleash/Flags';
import { useFlag } from '@proton/unleash/useFlag';

// Drive's code (the SDK and its polyfill) must only ever be reached through lazy chunks (this starter and the file picker), never statically.
const DriveStarter = lazy(() => import(/* webpackChunkName: "mail-drive-starter" */ './DriveStarter'));
const MailDriveFilePicker = lazy(
    () => import(/* webpackChunkName: "mail-drive-file-picker" */ './MailDriveFilePicker')
);

export type ShowDriveFilePicker = (options: DrivePickerModalOptions) => void;

// Null until the Drive client has started, and whenever neither Save to Drive nor Send from Drive is available.
const MailDriveContext = createContext<ProtonDriveClient | null>(null);
// Undefined until Drive has started and the picker has loaded, and whenever Send from Drive isn't available.
const ShowDriveFilePickerContext = createContext<ShowDriveFilePicker | undefined>(undefined);

interface MailDrive {
    drive: ProtonDriveClient | null;
    isDriveAvailable: boolean;
}

export const useMailDrive = (): MailDrive => {
    const drive = useContext(MailDriveContext);
    return { drive, isDriveAvailable: drive !== null };
};

export const useShowDriveFilePicker = () => {
    return useContext(ShowDriveFilePickerContext);
};

interface MailDriveProviderProps {
    children: ReactNode;
}

/**
 * Loads and starts Drive for people with Save to Drive or Send from Drive on and Drive in their app list, then
 * Drive's file picker for those with Send from Drive. Both sit beside Mail rather than around it, so Drive
 * arriving or failing never remounts Mail.
 */
export const MailDriveProvider = ({ children }: MailDriveProviderProps) => {
    const isSaveToDriveOn = useFlag(MailFeatureFlag.MailSaveToDrive);
    const isSendFromDriveOn = useFlag(MailFeatureFlag.MailSendFromDrive);
    const isAnyDriveFeatureOn = isSaveToDriveOn || isSendFromDriveOn;
    const availableApps = useAvailableApps();
    const isEnabled = isAnyDriveFeatureOn && availableApps.includes(APPS.PROTONDRIVE);

    const [drive, setDrive] = useState<ProtonDriveClient | null>(null);
    // A failed download or start stays failed until the next page load.
    const [hasFailed, setHasFailed] = useState(false);

    const handleError = () => {
        setHasFailed(true);
    };

    const [showDriveFilePicker, setShowDriveFilePicker] = useState<ShowDriveFilePicker>();
    // Like Drive, a failed picker download (offline, outdated chunk after a deploy) stays failed until the next page load.
    const [hasPickerFailed, setHasPickerFailed] = useState(false);
    const isPickerEnabled = isEnabled && isSendFromDriveOn && drive !== null && !hasPickerFailed;

    const handlePickerReady = useCallback((show: ShowDriveFilePicker | undefined) => {
        // Wrapped, as setState calls a function it's given as an updater
        setShowDriveFilePicker(() => show);
    }, []);

    const handlePickerError = () => {
        setHasPickerFailed(true);
    };

    return (
        <MailDriveContext.Provider value={isEnabled ? drive : null}>
            <ShowDriveFilePickerContext.Provider value={isPickerEnabled ? showDriveFilePicker : undefined}>
                {children}
            </ShowDriveFilePickerContext.Provider>
            {isEnabled && !hasFailed && (
                <ErrorBoundary component={null} initiative={SentryMailInitiatives.SAVE_TO_DRIVE} onError={handleError}>
                    <Suspense fallback={null}>
                        <DriveStarter onReady={setDrive} />
                    </Suspense>
                </ErrorBoundary>
            )}
            {isPickerEnabled && (
                <ErrorBoundary
                    component={null}
                    initiative={SentryMailInitiatives.SEND_FROM_DRIVE}
                    onError={handlePickerError}
                >
                    <Suspense fallback={null}>
                        <MailDriveFilePicker onReady={handlePickerReady} />
                    </Suspense>
                </ErrorBoundary>
            )}
        </MailDriveContext.Provider>
    );
};
