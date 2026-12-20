import type { ReactNode } from 'react';
import { Suspense, createContext, lazy, useContext, useState } from 'react';

import { useAvailableApps } from '@proton/account/availableApps/hooks';
import ErrorBoundary from '@proton/components/containers/app/ErrorBoundary';
import { APPS } from '@proton/shared/lib/constants';
import { useFlag } from '@proton/unleash/useFlag';

// Drive's code (the SDK, its file picker and its thumbnails) is only ever reached through this lazy chunk, never
// statically: visitors without an account never load it.
const DriveConnection = lazy(() => import(/* webpackChunkName: "translate-drive" */ './DriveConnection'));

export interface DriveFileRequest {
    /** The files that can be chosen, as the `accept` of a file input: extensions and types. */
    accept: string[];
    getMaxBytes: (name: string) => number;
    onFile: (file: File) => void;
    onTooLarge: (maxBytes: number) => void;
}

export interface TranslateDrive {
    chooseFile: (request: DriveFileRequest) => void;
    /** Saves a file to the root of My files and tells how it went. Never rejects. */
    saveFile: (file: Blob, name: string) => Promise<void>;
}

const DriveContext = createContext<TranslateDrive | undefined>(undefined);

/**
 * Undefined while it isn't there: signed out, for an account without Drive, until Drive's code has loaded, and for the
 * rest of the visit once it failed to.
 */
export const useTranslateDrive = () => useContext(DriveContext);

/** It sits beside the app rather than around it, so Drive arriving or failing never mounts the app again. */
export const TranslateDriveProvider = ({ children }: { children: ReactNode }) => {
    const isEnabled = useFlag('TranslateDrive');
    const isAvailable = useAvailableApps().includes(APPS.PROTONDRIVE) && isEnabled;
    const [drive, setDrive] = useState<TranslateDrive>();
    const [hasFailed, setHasFailed] = useState(false);

    return (
        <DriveContext.Provider value={isAvailable && !hasFailed ? drive : undefined}>
            {children}
            {isAvailable && !hasFailed && (
                <ErrorBoundary component={null} onError={() => setHasFailed(true)}>
                    <Suspense fallback={null}>
                        <DriveConnection onReady={setDrive} />
                    </Suspense>
                </ErrorBoundary>
            )}
        </DriveContext.Provider>
    );
};
