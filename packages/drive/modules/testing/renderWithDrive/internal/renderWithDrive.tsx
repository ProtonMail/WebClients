import type { ReactElement } from 'react';

import type { ProtonDriveClient } from '@protontech/drive-sdk';

import { renderWithProviders } from '@proton/components/testing/renderWithProviders';
import type { WithReduxStoreProps } from '@proton/components/testing/with-redux-store';

import { FakeDriveClient, FakeDrivePhotosClient, setDriveClientsForTest } from '../..';
import type { ProtonDrivePhotosClient } from '../../../../sdk';
import { resetBusDriverForTest } from '../../../busDriver';

// Renders `ui` with the app providers, the given Drive clients (fakes by default) and a fresh BusDriver.
export const renderWithDrive = (
    ui: ReactElement,
    {
        drive = new FakeDriveClient(),
        photos = new FakeDrivePhotosClient(),
        preloadedState,
        initialUrl,
        container,
    }: {
        drive?: ProtonDriveClient;
        photos?: ProtonDrivePhotosClient;
        preloadedState?: WithReduxStoreProps['preloadedState'];
        initialUrl?: string;
        container?: HTMLElement;
    } = {}
) => {
    setDriveClientsForTest({ drive, photos });
    resetBusDriverForTest();
    return renderWithProviders(ui, { preloadedState, initialUrl, container });
};
