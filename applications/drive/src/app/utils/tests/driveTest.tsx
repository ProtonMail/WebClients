import { test } from 'vitest';

import type {
    FakeDownloads,
    FakeDriveClient,
    FakeDrivePhotosClient,
    FakePhotosConfig,
    FakeSharedWithMeItem,
    FakeVolumeConfig,
} from '@proton/drive/modules/testing';
import {
    AlbumsPage,
    CancelAllTransfersModal,
    CancelFailedTransfersModal,
    ComputersPage,
    ContextMenu,
    CreateFolderModal,
    DuplicateFileModal,
    FileBrowser,
    FileDetailsModal,
    MoveToFolderModal,
    MyFilesPage,
    Notifications,
    PhotosPage,
    PreviewPage,
    RemoveDeviceModal,
    RenameAlbumModal,
    RevisionsModal,
    ShareLinkModal,
    ShareModal,
    ShareModalSettings,
    SharedLinksPage,
    SharedWithMePage,
    Sidebar,
    SubmitReportModal,
    Toolbar,
    TransferManager,
    TrashPage,
} from '@proton/drive/modules/testing/pageObjects';
import { createVitestBrowserPageDriver } from '@proton/drive/modules/testing/vitestBrowserPageDriver';

import { downloadManager } from '../../modules/download/DownloadManager';
import { currentAppPath, renderDriveApp } from './renderDriveApp';

const driver = createVitestBrowserPageDriver({ path: currentAppPath });

// Same element as the Notifications page object.
const NOTIFICATION_SELECTOR = '.notification .notification__content';

/** Records the text of every notification shown, until stopped. */
const recordNotifications = () => {
    const texts = new Set<string>();
    const record = () => {
        for (const element of document.querySelectorAll(NOTIFICATION_SELECTOR)) {
            texts.add(element.textContent ?? '');
        }
    };
    const observer = new MutationObserver(record);
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    return {
        stop: () => {
            record();
            observer.disconnect();
            return [...texts];
        },
    };
};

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
    computersPage: ComputersPage;
    removeDeviceModal: RemoveDeviceModal;
    trashPage: TrashPage;
    myFilesPage: MyFilesPage;
    createFolderModal: CreateFolderModal;
    moveToFolderModal: MoveToFolderModal;
    fileDetailsModal: FileDetailsModal;
    contextMenu: ContextMenu;
    transferManager: TransferManager;
    duplicateFileModal: DuplicateFileModal;
    sharedLinksPage: SharedLinksPage;
    shareModal: ShareModal;
    shareLinkModal: ShareLinkModal;
    shareModalSettings: ShareModalSettings;
    /** What other users share with the user, as the e2e `share.members` of their volume. */
    sharedWithMe: Record<string, FakeSharedWithMeItem>;
    /** The feature flags turned on, as the e2e `driveFeaturesToMock`. */
    featureFlags: string[];
    /** The bytes the user can still upload, as the backend's quota; unlimited when undefined. */
    availableSpace: number | undefined;
    sharedWithMePage: SharedWithMePage;
    submitReportModal: SubmitReportModal;
    /** Photos and albums, as the albums and photos of the e2e test accounts. */
    photosConfig: FakePhotosConfig | undefined;
    photos: FakeDrivePhotosClient;
    photosPage: PhotosPage;
    albumsPage: AlbumsPage;
    previewPage: PreviewPage;
    renameAlbumModal: RenameAlbumModal;
    /** How the fake downloads go: `downloads.behaviour = 'hang'`. */
    downloads: FakeDownloads;
    cancelAllTransfersModal: CancelAllTransfersModal;
    cancelFailedTransfersModal: CancelFailedTransfersModal;
    revisionModal: RevisionsModal;
};

/**
 * Browser tests of the whole Drive app, as the e2e `userFixture`: renders the app at `url` with `volumeConfig` before
 * each test, and gives the tests the e2e page objects. Set the options with `driveTest.scoped({ volumeConfig })`.
 */
export const driveTest = test.extend<DriveFixtures>({
    volumeConfig: {},
    url: '/',
    app: [
        // Needs `notifications` to record the notifications from the first render.
        async (
            { volumeConfig, url, photosConfig, sharedWithMe, featureFlags, availableSpace, notifications: _ },
            provide
        ) => {
            try {
                await provide(
                    await renderDriveApp({
                        volume: volumeConfig,
                        url,
                        photos: photosConfig,
                        sharedWithMe,
                        featureFlags,
                        availableSpace,
                    })
                );
            } finally {
                // The download manager is shared across tests.
                await downloadManager.clear();
            }
        },
        { auto: true },
    ],
    drive: async ({ app }, provide) => provide(app.drive),
    // As the e2e fixture: fails the test on any notification it did not verify.
    notifications: async ({}, provide) => {
        const notifications = new Notifications(driver);
        const recorder = recordNotifications();
        await provide(notifications);
        const unexpected = recorder.stop().filter((text) => !notifications.expectedNotifications.includes(text));
        if (unexpected.length > 0) {
            throw new Error(`Caught an unexpected notification: ${JSON.stringify(unexpected)}`);
        }
    },
    sidebar: async ({}, provide) => provide(new Sidebar(driver)),
    toolbar: async ({}, provide) => provide(new Toolbar(driver)),
    fileBrowser: async ({}, provide) => provide(new FileBrowser(driver)),
    computersPage: async ({ notifications }, provide) => provide(new ComputersPage(driver, notifications)),
    removeDeviceModal: async ({}, provide) => provide(new RemoveDeviceModal(driver)),
    trashPage: async ({ notifications }, provide) => provide(new TrashPage(driver, notifications)),
    myFilesPage: async ({ notifications }, provide) => provide(new MyFilesPage(driver, notifications)),
    createFolderModal: async ({}, provide) => provide(new CreateFolderModal(driver)),
    moveToFolderModal: async ({}, provide) => provide(new MoveToFolderModal(driver)),
    fileDetailsModal: async ({}, provide) => provide(new FileDetailsModal(driver)),
    contextMenu: async ({}, provide) => provide(new ContextMenu(driver)),
    transferManager: async ({}, provide) => provide(new TransferManager(driver)),
    duplicateFileModal: async ({}, provide) => provide(new DuplicateFileModal(driver)),
    sharedLinksPage: async ({ notifications }, provide) => provide(new SharedLinksPage(driver, notifications)),
    shareModal: async ({}, provide) => provide(new ShareModal(driver)),
    shareLinkModal: async ({}, provide) => provide(new ShareLinkModal(driver)),
    shareModalSettings: async ({}, provide) => provide(new ShareModalSettings(driver)),
    sharedWithMe: {},
    featureFlags: [],
    availableSpace: undefined,
    sharedWithMePage: async ({ notifications }, provide) => provide(new SharedWithMePage(driver, notifications)),
    submitReportModal: async ({}, provide) => provide(new SubmitReportModal(driver)),
    photosConfig: undefined,
    photos: async ({ app }, provide) => provide(app.photos),
    photosPage: async ({ notifications }, provide) => provide(new PhotosPage(driver, notifications)),
    albumsPage: async ({ notifications }, provide) => provide(new AlbumsPage(driver, notifications)),
    previewPage: async ({ notifications }, provide) => provide(new PreviewPage(driver, notifications)),
    renameAlbumModal: async ({}, provide) => provide(new RenameAlbumModal(driver)),
    downloads: async ({ app }, provide) => provide(app.downloads),
    cancelAllTransfersModal: async ({}, provide) => provide(new CancelAllTransfersModal(driver)),
    cancelFailedTransfersModal: async ({}, provide) => provide(new CancelFailedTransfersModal(driver)),
    revisionModal: async ({}, provide) => provide(new RevisionsModal(driver)),
});
