import { cleanup } from '@testing-library/react';
import { afterEach, describe, it } from 'vitest';

import { FakeDrivePhotosClient, type FakeVolumeConfig, createFakeDriveVolume } from '@proton/drive/modules/testing';
import { createHappyDomPageDriver } from '@proton/drive/modules/testing/happyDomPageDriver';
import { Notifications, TrashPage } from '@proton/drive/modules/testing/pageObjects';
import { renderWithDrive } from '@proton/drive/modules/testing/renderWithDrive';
import { DEFAULT_USER_SETTINGS } from '@proton/shared/lib/drive/constants';
import { buildUser } from '@proton/shared/testing/buildUser';

import { ActiveShareProvider } from '../../../legacy/hooks/drive/useActiveShare';
import { useUserSettingsStore } from '../../../modules/userSettings';
import { TrashView } from './TrashView';

const driver = createHappyDomPageDriver();
const trashPage = new TrashPage(driver, new Notifications(driver));

/** Renders the trash on `config`, with no photos in the trash, as the trash page of the app does. */
const renderTrash = (config: FakeVolumeConfig) => {
    const { drive } = createFakeDriveVolume(config);
    const photos = new FakeDrivePhotosClient();
    photos.iterateTrashedNodeUids = async function* () {
        yield* [];
    };
    // As App.tsx once the Drive settings are loaded.
    useUserSettingsStore.getState().initialize(buildUser(), {
        UserSettings: DEFAULT_USER_SETTINGS,
        Defaults: { RevisionRetentionDays: DEFAULT_USER_SETTINGS.RevisionRetentionDays, PhotoTags: [] },
    });
    renderWithDrive(
        <ActiveShareProvider defaultShareRoot={{ volumeId: 'volume', shareId: 'share', linkId: 'root' }}>
            {/* The empty trash placeholder is found in the app's main area. */}
            <main>
                <TrashView />
            </main>
        </ActiveShareProvider>,
        { drive, photos }
    );
};

describe('TrashView', () => {
    // Unmounts before the setup resets the stores after each test: the view reads the user settings on every render.
    afterEach(cleanup);

    // Same check as e2e empty-trash.test.ts "Empty trash should show disabled Empty trash button with no files in trash".
    it('disables Empty trash when the trash is empty', async () => {
        renderTrash({ activeFile: { name: 'test.txt', mime: 'text/plain' } });

        // The button is disabled until the trash loads: wait for the empty trash first.
        await trashPage.waitForEmptyList(5000);
        await trashPage.emptyTrashNotification.verifyEmptyTrashDisabled();
    });

    it('enables Empty trash when the trash has an item', async () => {
        renderTrash({ trashedFile: { name: 'test.txt', mime: 'text/plain', state: 'Trashed' } });

        await trashPage.emptyTrashNotification.verifyEmptyTrashEnabled();
    });
});
