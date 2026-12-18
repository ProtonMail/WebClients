import { test } from 'vitest';

import type { FakeDriveClient, FakeVolumeConfig } from '@proton/drive/modules/testing';
import { FileBrowser, Notifications, Sidebar, Toolbar } from '@proton/drive/modules/testing/pageObjects';
import { createVitestBrowserPageDriver } from '@proton/drive/modules/testing/vitestBrowserPageDriver';

import { currentAppPath, renderDriveApp } from './renderDriveApp';

const driver = createVitestBrowserPageDriver({ path: currentAppPath });

type DriveFixtures = {
    /** My files, as the e2e `volumeConfig`. */
    volumeConfig: FakeVolumeConfig;
    url: string;
    /** The app, rendered before each test. */
    app: Awaited<ReturnType<typeof renderDriveApp>>;
    drive: FakeDriveClient;
    // The page objects of the e2e fixtures (tests/drive/base.ts), under the same names. Add one when a test needs it.
    notifications: Notifications;
    sidebar: Sidebar;
    toolbar: Toolbar;
    fileBrowser: FileBrowser;
};

/**
 * Browser tests of the whole Drive app, as the e2e `userFixture`: renders the app at `url` with `volumeConfig` before
 * each test, and gives the tests the e2e page objects. Set the options with `driveTest.scoped({ volumeConfig })`.
 */
export const driveTest = test.extend<DriveFixtures>({
    volumeConfig: {},
    url: '/',
    app: [
        async ({ volumeConfig, url }, provide) => {
            await provide(await renderDriveApp({ volume: volumeConfig, url }));
        },
        { auto: true },
    ],
    drive: async ({ app }, provide) => provide(app.drive),
    notifications: async ({}, provide) => provide(new Notifications(driver)),
    sidebar: async ({}, provide) => provide(new Sidebar(driver)),
    toolbar: async ({}, provide) => provide(new Toolbar(driver)),
    fileBrowser: async ({}, provide) => provide(new FileBrowser(driver)),
});
