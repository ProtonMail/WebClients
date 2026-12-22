import { describe, expect } from 'vitest';

import type { FakeDrivePhotosClient } from '@proton/drive/modules/testing';
import {
    NotificationsText,
    ToolbarButtons,
    getPhotosAddedToAlbumNotificationText,
} from '@proton/drive/modules/testing/pageObjects';

import { driveTest as test } from '../utils/tests/driveTest';
import { scenario10 } from './photos.setup';

const { photos, albums } = scenario10;

const coverOf = async (client: FakeDrivePhotosClient, albumUid: string) =>
    (await client.getNode(albumUid)).album?.coverPhotoNodeUid;

describe('Album creation', () => {
    test.scoped({ url: '/photos/albums', photosConfig: scenario10 });

    // Same check as e2e create-album.test.ts "Create an empty album".
    test('creates an empty album', async ({ albumsPage, notifications }) => {
        const albumName = 'kitty';
        await albumsPage.hasMounted();

        await albumsPage.createAlbum({ albumName });
        await notifications.verifySuccessText(`"${albumName}" ${NotificationsText.successCreate}`);

        await albumsPage.verifyEmptyAlbumState(albumName);
    });
});

describe('Adding photos to album', () => {
    describe('from the photos tab', () => {
        test.scoped({ url: '/photos', photosConfig: scenario10 });

        // Same check as e2e add-photos-to-album.test.ts "from photos tab multiple photos to existing album".
        test('adds several photos to an existing album', async ({ photosPage, notifications, albumsPage }) => {
            const photosToAdd = [photos.catBush.name, photos.catWindow.name, photos.catDoor.name];
            await photosPage.hasMounted();

            await photosPage.addPhotosToAlbumPhotosTab({
                photos: photosToAdd,
                albumName: albums.albumForPhotos.name,
                existing: true,
            });

            await notifications.verifySuccessText(
                getPhotosAddedToAlbumNotificationText(photosToAdd.length, albums.albumForPhotos.name)
            );

            await albumsPage.verifyPhotosExist({ exists: true, photoNames: photosToAdd });
            await albumsPage.verifyAlbumPhotoCount(albums.albumForPhotos.photos.length + photosToAdd.length);
        });

        // Same check as e2e add-photos-to-album.test.ts "from photos tab a single photo to new album".
        test('adds a photo to a new album', async ({ photosPage, notifications, albumsPage, app }) => {
            const albumName = 'kitty';
            await photosPage.hasMounted();

            await photosPage.addPhotosToAlbumPhotosTab({ photos: photos.catBush.name, albumName, existing: false });

            await notifications.verifySuccessText(`"${albumName}" ${NotificationsText.successCreate}`);
            await notifications.verifySuccessText(getPhotosAddedToAlbumNotificationText(1, albumName));

            await albumsPage.verifyPhotosExist({ exists: true, photoNames: [photos.catBush.name] });
            await albumsPage.verifyAlbumNotEmptyState(albumName, app.user.Name, 1);

            await albumsPage.goBackToAlbumView();
            await albumsPage.verifyAlbumsExist(albumName);
        });
    });

    describe('from an album', () => {
        test.scoped({ url: '/photos/albums', photosConfig: scenario10 });

        // Same check as e2e add-photos-to-album.test.ts "from within an album view to album that has photos".
        test('adds a photo from inside an album', async ({ albumsPage, toolbar, notifications }) => {
            const album = albums.photosInStream;
            await albumsPage.hasMounted();

            await albumsPage.openAlbum({ itemName: album.name });
            await albumsPage.verifyAlbumPhotoCount(album.photos.length);

            await toolbar.click(ToolbarButtons.addPhotoToAlbum);

            await albumsPage.selectPhotos(photos.catBush.name);
            await toolbar.click(ToolbarButtons.addPhotoToAlbum);
            await notifications.verifySuccessText(getPhotosAddedToAlbumNotificationText(1, album.name));

            await albumsPage.verifyPhotosExist({ photoNames: [photos.catBush.name] });
            await albumsPage.verifyAlbumPhotoCount(album.photos.length + 1);
        });
    });
});

describe('Album cover changes', () => {
    describe('from an album', () => {
        test.scoped({ url: '/photos/albums', photosConfig: scenario10 });

        // Same check as e2e set-album-cover.test.ts "Should change album cover by selecting a photo and setting new cover".
        test('sets a photo as the album cover', async ({ albumsPage, notifications, photos: client }) => {
            await albumsPage.hasMounted();

            await albumsPage.openAlbum({ itemName: albums.albumForPhotos.name });
            const previousCoverSrc = await albumsPage.setAlbumGalleryCover(photos.albumCatBlackBack.name);

            await notifications.verifySuccessText(NotificationsText.successAlbumCoverChange);

            await albumsPage.verifyCoverSet(previousCoverSrc);
            await albumsPage.verifyCoverSetInAlbumsView(albums.albumForPhotos.name);
            // The cover image reloads either way: check the cover changed, which the e2e test can't.
            expect(await coverOf(client, 'photos~album-albumForPhotos')).toBe('photos~albumCatBlackBack');
        });
    });

    describe('from the preview', () => {
        test.scoped({ url: '/photos/albums', photosConfig: scenario10 });

        // Same check as e2e set-album-cover.test.ts "Should set album cover from preview screen".
        test('sets the album cover from the preview', async ({
            albumsPage,
            notifications,
            previewPage,
            photos: client,
        }) => {
            await albumsPage.hasMounted();

            await albumsPage.openAlbum({ itemName: albums.albumForPhotos.name });
            await albumsPage.waitForAlbumOwnership();
            await albumsPage.openPhotoPreview(photos.albumCatBlackBack.name);

            await previewPage.hasMounted();
            await previewPage.clickSetAlbumCover();
            await notifications.verifySuccessText(NotificationsText.successAlbumCoverChange);
            await previewPage.close();

            await albumsPage.verifyCoverSet();
            await albumsPage.verifyCoverSetInAlbumsView(albums.albumForPhotos.name);
            // As above.
            expect(await coverOf(client, 'photos~album-albumForPhotos')).toBe('photos~albumCatBlackBack');
        });
    });

    describe('from the photos tab', () => {
        test.scoped({ url: '/photos', photosConfig: scenario10 });

        // Same check as e2e set-album-cover.test.ts "Should set album cover photo automatically when creating an album with 1 photo".
        test('sets the cover of a new album with one photo', async ({
            photosPage,
            notifications,
            photos: client,
            albumsPage,
        }) => {
            const albumName = 'kitty';
            await photosPage.hasMounted();

            await photosPage.addPhotosToAlbumPhotosTab({ photos: photos.catBush.name, albumName, existing: false });

            await notifications.verifySuccessText(`"${albumName}" ${NotificationsText.successCreate}`);
            await notifications.verifySuccessText(getPhotosAddedToAlbumNotificationText(1, albumName));

            await albumsPage.verifyCoverExists();
            await albumsPage.goBackToAlbumView();
            await albumsPage.verifyCoverExistsInAlbumsView(albumName);
            expect(await coverOf(client, 'photos~album-new-1')).toBe('photos~catBush');
        });

        // Same check as e2e set-album-cover.test.ts "Should set album cover photo automatically (first selected photo) when creating an album with multiple photos".
        test('sets the cover of a new album with several photos', async ({
            photosPage,
            notifications,
            photos: client,
            albumsPage,
        }) => {
            // Scenario10Photos.lastMonth.categoryPhotoNames
            const lastMonthPhotos = [photos.videoTree.name, photos.catWindow.name, photos.catDoor.name];
            const albumName = 'kitty';
            await photosPage.hasMounted();

            await photosPage.addPhotosToAlbumPhotosTab({ photos: lastMonthPhotos, albumName, existing: false });

            await notifications.verifySuccessText(`"${albumName}" ${NotificationsText.successCreate}`);
            await notifications.verifySuccessText(
                getPhotosAddedToAlbumNotificationText(lastMonthPhotos.length, albumName)
            );

            await albumsPage.verifyCoverExists();
            await albumsPage.goBackToAlbumView();
            await albumsPage.verifyCoverExistsInAlbumsView(albumName);
            expect(await coverOf(client, 'photos~album-new-1')).toBe('photos~videoTree');
        });
    });
});

describe('Saving a cloud photo to stream', () => {
    test.scoped({ url: '/photos/albums', photosConfig: scenario10 });

    // Same check as e2e save-photo-to-stream.test.ts "Saving a photo through toolbar button".
    test('saves a photo of an album to the timeline', async ({ albumsPage, toolbar, notifications, photosPage }) => {
        const photo = photos.albumCatBlackBack;
        await albumsPage.hasMounted();

        await albumsPage.openAlbum({ itemName: albums.albumForPhotos });

        await albumsPage.selectPhotos(photo);

        await toolbar.verifySingleButtonState({ button: ToolbarButtons.albumSavePhoto, visible: true });

        await toolbar.click(ToolbarButtons.albumSavePhoto);
        await notifications.verifySuccessText(NotificationsText.photoSaved);
        await albumsPage.deselectPhotos(photo.name);

        await toolbar.verifySingleButtonState({ button: ToolbarButtons.albumSavePhoto, visible: false });

        await albumsPage.goBackToAlbumView();

        await toolbar.selectPhotosAlbumsTab('Photos');

        await photosPage.verifyPhotosExist({ photoNames: photo.name, exists: true });
    });
});

describe('Album renaming', () => {
    test.scoped({ url: '/photos/albums', photosConfig: scenario10 });

    // Same check as e2e rename-album.test.ts "same name succeeds".
    test('renames an album to its own name', async ({ albumsPage, renameAlbumModal, notifications }) => {
        const name = albums.activeAlbumShared.name;
        await albumsPage.hasMounted();

        await albumsPage.tryRenameAlbum(name, name);
        await renameAlbumModal.submit();
        await notifications.verifySuccessText(NotificationsText.successAlbumRename);

        await albumsPage.verifyAlbumsExist(name);
    });

    // Same check as e2e rename-album.test.ts "change name with extra characters succeeds".
    test('renames an album to a name with extra characters', async ({
        albumsPage,
        renameAlbumModal,
        notifications,
    }) => {
        const oldName = albums.albumForPhotos.name;
        const newName = `renamed_${oldName}***`;
        await albumsPage.hasMounted();

        await albumsPage.tryRenameAlbum(oldName, newName);
        await renameAlbumModal.submit();
        await notifications.verifySuccessText(NotificationsText.successAlbumRename);

        await albumsPage.verifyRenamedSuccess(oldName, newName);
    });

    // Same check as e2e rename-album.test.ts "emojis succeeds".
    test('renames an album to a name with emojis', async ({ albumsPage, renameAlbumModal, notifications }) => {
        const oldName = albums.photosInStream.name;
        const newName = `😎🌴${oldName}`;
        await albumsPage.hasMounted();

        await albumsPage.tryRenameAlbum(oldName, newName);
        await renameAlbumModal.submit();
        await notifications.verifySuccessText(NotificationsText.successAlbumRename);

        await albumsPage.verifyRenamedSuccess(oldName, newName);
    });

    // Same check as e2e rename-album.test.ts "max characters succeeds".
    test('renames an album to a name of 255 characters', async ({ albumsPage, renameAlbumModal, notifications }) => {
        const oldName = albums.withInvitation.name;
        const newName = 'a'.repeat(255);
        await albumsPage.hasMounted();

        await albumsPage.tryRenameAlbum(oldName, newName);
        await renameAlbumModal.submit();
        await notifications.verifySuccessText(NotificationsText.successAlbumRename);

        await albumsPage.verifyRenamedSuccess(oldName, newName);
    });

    // Same check as e2e rename-album.test.ts "renaming to existing name should succeed".
    test('renames an album to the name of another album', async ({ albumsPage, renameAlbumModal, notifications }) => {
        const newName = albums.albumForPhotos.name;
        await albumsPage.hasMounted();

        await albumsPage.tryRenameAlbum(albums.activeAlbumShared.name, newName);
        await renameAlbumModal.submit();
        await notifications.verifySuccessText(NotificationsText.successAlbumRename);

        await albumsPage.verifySameNameCount(newName, 2);
    });
});
