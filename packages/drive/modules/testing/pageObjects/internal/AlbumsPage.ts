import { CreateAlbumModal } from './CreateAlbumModal';
import { DeleteAlbumModal } from './DeleteAlbumModal';
import { LeaveAlbumShareModal } from './LeaveAlbumShareModal';
import type { Notifications } from './Notifications';
import { PhotosPage } from './PhotosPage';
import { RemovePhotoFromAlbumModal } from './RemovePhotoFromAlbumModal';
import { RenameAlbumModal } from './RenameAlbumModal';
import type { DropdownButtonsNames } from './ShareModal';
import { ToolbarButtons } from './Toolbar';
import {
    type EmptyPageTextInfo,
    FIVE_SECONDS,
    NotificationsText,
    getItemSharedNotificationText,
    getPhotosRemovedFromAlbumNotificationText,
} from './constants';
import type { PageDriver, PageLocator } from './driver';

export enum AlbumTags {
    all = 'All',
    myAlbums = 'My Albums',
    sharedByMe = 'Shared',
    sharedWithMe = 'Shared with me',
}

export enum AlbumOptions {
    rename = 'Rename album',
    share = 'Share album',
    delete = 'Delete album',
}

export enum AlbumViewOptions {
    details = 'Details',
    delete = 'Delete album',
    leaveShare = 'Leave album',
}

export const AlbumsToolbarBtns = {
    photosTabNothingSelected: [ToolbarButtons.uploadPhoto, ToolbarButtons.photosTab, ToolbarButtons.albumsTab],
    photosTabSinglePhotoSelected: [
        ToolbarButtons.photosClearSelection,
        ToolbarButtons.downloadAlbumPhoto,
        ToolbarButtons.shareAlbumPhoto,
        ToolbarButtons.addPhotoToAlbum,
        ToolbarButtons.moveToTrash,
    ],
    photosTabMultiplePhotosSelected: [
        ToolbarButtons.photosClearSelection,
        ToolbarButtons.downloadAlbumPhoto,
        ToolbarButtons.albumShareMultiple,
        ToolbarButtons.addPhotoToAlbum,
        ToolbarButtons.moveToTrash,
    ],
    albumView: [ToolbarButtons.albumViewNewAlbum, ToolbarButtons.albumsTab, ToolbarButtons.photosTab],
    albumEmptyView: [
        ToolbarButtons.addPhotoToAlbum,
        ToolbarButtons.shareAlbum,
        ToolbarButtons.albumMoreOptions,
        ToolbarButtons.albumsGoBack,
    ],
    albumViewNothingSelected: [
        ToolbarButtons.albumsGoBack,
        ToolbarButtons.addPhotoToAlbum,
        ToolbarButtons.downloadAlbum,
        ToolbarButtons.shareAlbum,
        ToolbarButtons.albumMoreOptions,
    ],
    albumViewSinglePhotoSelected: [
        ToolbarButtons.photosClearSelection,
        ToolbarButtons.downloadAlbumPhoto,
        ToolbarButtons.albumSavePhoto,
        ToolbarButtons.setAlbumCoverPhoto,
        ToolbarButtons.shareAlbumPhoto,
        ToolbarButtons.removeAlbumPhoto,
    ],
    albumsViewMultiplePhotosSelected: [
        ToolbarButtons.photosClearSelection,
        ToolbarButtons.downloadAlbumPhoto,
        ToolbarButtons.removeAlbumPhoto,
        ToolbarButtons.albumSavePhoto,
    ],
    albumsTab: [ToolbarButtons.albumViewNewAlbum, ToolbarButtons.albumsTab, ToolbarButtons.photosTab],
};

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export class AlbumsPage extends PhotosPage {
    private readonly createAlbumModal: CreateAlbumModal;
    private readonly renameAlbumModal: RenameAlbumModal;
    private readonly deleteAlbumModal: DeleteAlbumModal;
    private readonly leaveAlbumShareModal: LeaveAlbumShareModal;
    private readonly removePhotoFromAlbumModal: RemovePhotoFromAlbumModal;

    private readonly goBackToAlbumsTabButton: PageLocator;

    private readonly albumsCard: PageLocator;

    private readonly allFilter: PageLocator;
    private readonly favoritesFilter: PageLocator;
    private readonly sharedFilter: PageLocator;
    private readonly sharedWithMeFilter: PageLocator;

    private readonly albumViewEmptyState: PageLocator;
    private readonly emptyAlbumImage: PageLocator;
    private readonly emptyAlbumButton: PageLocator;

    private readonly gCoverSection: PageLocator;
    private readonly albumViewCoverImage: PageLocator;
    private readonly albumViewCoverInfo: PageLocator;
    private readonly albumViewAlbumName: PageLocator;
    private readonly albumViewDateAndCount: PageLocator;
    private readonly albumViewAvatars: PageLocator;
    private readonly albumViewShareButton: PageLocator;
    private readonly albumToolbarShareButton: PageLocator;

    private readonly inviteField: PageLocator;

    constructor(driver: PageDriver, notifications: Notifications) {
        super(driver, notifications);
        const { root, actions } = driver;

        this.createAlbumModal = new CreateAlbumModal(driver);
        this.renameAlbumModal = new RenameAlbumModal(driver);
        this.deleteAlbumModal = new DeleteAlbumModal(driver);
        this.leaveAlbumShareModal = new LeaveAlbumShareModal(driver);
        this.removePhotoFromAlbumModal = new RemovePhotoFromAlbumModal(driver);

        // Same row as the toolbar's `photosMainToolbar`.
        this.goBackToAlbumsTabButton = actions.css(root, '.toolbar-row').getByRole('button', { name: 'Go back' });

        this.albumsCard = root.getByTestId('albums-card');

        this.allFilter = this.filterToolbar.getByRole('button', { name: 'All' });
        this.favoritesFilter = this.filterToolbar.getByRole('button', { name: 'My Albums' });
        this.sharedFilter = this.filterToolbar.getByRole('button', { name: 'Shared', exact: true });
        this.sharedWithMeFilter = this.filterToolbar.getByRole('button', { name: 'Shared with me', exact: true });

        this.albumViewEmptyState = root.getByTestId('album-gallery-empty-view');
        this.emptyAlbumImage = actions.css(this.albumViewEmptyState, 'img');
        this.emptyAlbumButton = this.albumViewEmptyState.getByTestId('add-to-album');

        this.gCoverSection = root.getByTestId('album-gallery-cover-section');

        this.albumViewCoverImage = this.gCoverSection.getByTestId('cover-image');
        this.albumViewCoverInfo = this.gCoverSection.getByTestId('cover-info');
        this.albumViewAlbumName = this.albumViewCoverInfo.getByRole('heading', { level: 1 });
        this.albumViewDateAndCount = this.albumViewCoverInfo.getByRole('paragraph');
        this.albumViewAvatars = this.albumViewCoverInfo.getByTestId('user-avatar');
        this.albumViewShareButton = this.albumViewCoverInfo.getByTestId('cover-share');
        this.albumToolbarShareButton = root.getByTestId('toolbar-share-album');
        this.inviteField = actions.css(root, '.banner-invite');
        this.scrollContainer = actions.css(root, '.overflow-auto').last();
    }

    async goBackToAlbumView() {
        await this.goBackToAlbumsTabButton.click();
        await this.waitUntilThumbnailsAreLoaded();
    }

    /** The UI part of the e2e `hasMounted`, once the app has loaded. */
    override async hasMounted({ empty }: { empty?: boolean } = { empty: false }) {
        // not 100% should be like this, no options to verify
        // with current development level
        await this.toolbar.verifySingleButtonState({
            button: ToolbarButtons.albumViewNewAlbum,
            visible: true,
        });

        await this.toolbar.verifyPhotosTabVisible();
        await this.toolbar.verifyTabSelected('Albums');

        if (!empty) {
            await this.waitUntilThumbnailsAreLoaded();
        }
    }

    /**
     * Album name is in `H1` compared to empty page in `H3`
     */
    async verifyEmptyAlbumViewList({ headerText, infoText, buttonText }: EmptyPageTextInfo) {
        await this.verifyEmptyList(
            { headerText, infoText, buttonText },
            this.driver.root.getByTestId('album-gallery-empty-view')
        );
    }

    override async verifyAvailableFiltering() {
        await this.driver.expect.visible(this.allFilter, { message: 'All filter should be visible' });
        await this.driver.expect.visible(this.favoritesFilter, { message: 'Favorites filter should be visible' });
        await this.driver.expect.visible(this.sharedFilter, { message: 'Shared filter should be visible' });
        await this.driver.expect.visible(this.sharedWithMeFilter, {
            message: 'Shared with me filter should be visible',
        });
    }

    private getAlbum(albumName: string) {
        return this.driver.actions.has(this.albumsCard, this.driver.root.getByText(albumName, { exact: true }));
    }

    private async getInviteBannerElements(albumName: string, shareEmail: string) {
        const { actions, expect } = this.driver;
        const inviteField = actions.and(
            this.inviteField.filter({ hasText: shareEmail }),
            this.inviteField.filter({ hasText: albumName })
        );

        const joinButton = inviteField.getByRole('button', { name: 'Join album' });
        const declineButton = inviteField.getByRole('button', { name: 'Decline' });

        await expect.visible(joinButton, { message: 'Join button should be visible' });
        await expect.enabled(joinButton, true, { message: 'Join button should be enabled' });
        await expect.visible(declineButton, { message: 'Decline button should be visible' });
        await expect.enabled(declineButton, true, { message: 'Decline button should be enabled' });

        return { accept: joinButton, decline: declineButton, invite: inviteField };
    }

    async acceptInvite(albumName: string, shareEmail: string) {
        const { accept, invite } = await this.getInviteBannerElements(albumName, shareEmail);
        await accept.click();
        await this.notifications.verifySuccessText(NotificationsText.successShareInviteAccepted);

        await this.driver.expect.hidden(invite, { message: 'Invitation should be removed once accepted' });

        await this.hasMounted();
    }

    async declineInvitation(albumName: string, shareEmail: string) {
        const { decline, invite } = await this.getInviteBannerElements(albumName, shareEmail);
        await decline.click();

        await this.driver.expect.hidden(invite, { message: 'Invitation should be removed once declined' });
    }

    async leaveAlbum() {
        await this.selectAlbumViewOptions(AlbumViewOptions.leaveShare);
        await this.leaveAlbumShareModal.confirm();
        await this.notifications.verifySuccessText('File removed');
        await this.leaveAlbumShareModal.waitForClosed();
    }

    async removeOthersPhotosFromSharedAlbum({
        photosNames,
        saveToLocalStream = false,
        albumName,
    }: {
        photosNames: string[] | string;
        saveToLocalStream?: boolean;
        albumName: string;
    }) {
        const photos = typeof photosNames === 'string' ? [photosNames] : photosNames;
        await this.selectPhotos(...photos);

        await this.toolbar.click(ToolbarButtons.removeAlbumPhoto);

        await this.removePhotoFromAlbumModal.waitForOpened();

        if (saveToLocalStream) {
            await this.removePhotoFromAlbumModal.confirmButton.click();
        } else {
            await this.removePhotoFromAlbumModal.removeWithoutSaving.click();
        }

        await this.notifications.verifySuccessText(getPhotosRemovedFromAlbumNotificationText(photos.length, albumName));
        await this.removePhotoFromAlbumModal.waitForClosed();
    }

    async createAlbum({ albumName, submit = true }: { albumName: string; submit?: boolean }) {
        await this.toolbar.click(ToolbarButtons.albumViewNewAlbum);

        await this.createAlbumModal.waitForOpened();

        await this.createAlbumModal.inputName(albumName);

        if (submit) {
            await this.createAlbumModal.submit();
            await this.createAlbumModal.waitForClosed();
        }
    }

    async verifyEmptyAlbumState(albumName: string) {
        const { expect } = this.driver;
        await expect.visible(this.emptyAlbumButton, { message: 'Empty album button should be visible' });
        await expect.enabled(this.emptyAlbumButton, true, { message: 'Empty album button should be enabled' });

        await expect.visible(this.emptyAlbumImage, { message: 'Empty album image should be visible' });
        const imageSrc = this.driver.vitestBrowserOrigin
            ? /empty-image-album\.webp/
            : /empty-image-album\.4ebafc5c5cc7454182e4\.webp/;
        await expect.attribute(this.emptyAlbumImage, 'src', imageSrc, {
            message: 'Empty album image should have correct src element',
        });

        await expect.visible(this.albumViewEmptyState.getByRole('heading', { name: albumName }), {
            message: `Album heading should contain album name: "${albumName}"`,
        });
    }

    async verifyAlbumNotEmptyState(albumName: string, username: string, photosCount: number) {
        const { actions, expect } = this.driver;
        await expect.text(this.albumViewAlbumName, albumName, {
            message: `Album should have correct name "${albumName}`,
        });

        const text = (await actions.textContent(this.albumViewDateAndCount)) || 'undefined';
        const month = text.split(' ')[0];
        const dateInMonth = text.split(' ')[1];
        const year = text.split(' ')[2].replace('⋅', '');
        const date = month.concat(' ', dateInMonth, ' ', year);

        // `MMMM d, y`, as `January 5, 2026`
        const today = new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
        if (date !== today) {
            throw new Error(`Album date "${date}" should be today, "${today}"`);
        }

        await this.verifyAlbumPhotoCount(photosCount);

        await expect.text(this.albumViewAvatars, username.charAt(0), {
            message: 'Inside album avatars should be present',
            timeout: FIVE_SECONDS,
        });

        await expect.visible(this.albumViewShareButton, {
            message: 'Share button in album should be visible',
            timeout: FIVE_SECONDS,
        });
        await expect.enabled(this.albumViewShareButton, true, {
            message: 'Share button in album should be enabled',
            timeout: FIVE_SECONDS,
        });
    }

    async openAlbum({ itemName, empty }: { itemName: string | { name: string }; empty?: boolean }) {
        const albumName = typeof itemName === 'string' ? itemName : itemName.name;
        await this.getAlbum(albumName).click();
        if (empty) {
            return this.albumViewHasMounted({ empty: true, albumName });
        }
        await this.albumViewHasMounted();
    }

    /**
     * Waits until the app knows the user owns the open album: the toolbar's share button shows then.
     * The preview's "Set as album cover" button depends on it, and is not added once the preview is open
     */
    async waitForAlbumOwnership() {
        await this.driver.expect.visible(this.albumToolbarShareButton, {
            message: 'Album toolbar share button should be visible',
            timeout: FIVE_SECONDS,
        });
    }

    async openAlbumWithoutWait(itemName: string) {
        await this.getAlbum(itemName).click();
    }

    async albumViewHasMounted(params: { empty: false } | { empty: true; albumName: string } = { empty: false }) {
        await this.fileBrowser.waitToFinishLoading();
        if (params.empty) {
            return this.verifyEmptyAlbumState(params.albumName);
        }
        await this.waitUntilThumbnailsAreLoaded();
    }

    async verifyAlbumsExist(albumName: string | string[], timeout: number = 500) {
        const albums = Array.isArray(albumName) ? albumName : [albumName];
        for (const albumName of albums) {
            const album = this.getAlbum(albumName);
            await this.driver.expect.visible(album, { message: 'Album should exist', timeout });
        }
    }

    async verifyAlbumSharedWithMe(albumName: string) {
        const album = this.getAlbum(albumName);
        await this.driver.expect.visible(this.driver.actions.css(album, '.albums-card-share-icon'), {
            message: 'Album should have shared with me icon',
            timeout: 500,
        });
    }

    async verifySameNameCount(albumName: string, count: number) {
        await this.driver.expect.count(this.getAlbum(albumName), count, {
            message: 'Should have multiple same name albums',
        });
    }

    async verifyAlbumNotExists(albumName: string, timeout: number = 500) {
        const album = this.getAlbum(albumName);
        await this.driver.expect.hidden(album, { message: 'Album should not exist', timeout });
    }

    private getDropdownOption(option: string) {
        return this.driver.actions.css(this.driver.root, '.dropdown-content').getByRole('button', { name: option });
    }

    async selectAlbumOptions(albumName: string, option: AlbumOptions) {
        await this.getAlbum(albumName).getByTestId('dropdown-button').click();

        await this.getDropdownOption(option).click();

        // represents any modal (base modal action)
        await this.shareModal.waitForOpened();
    }

    async shareAlbumFromAlbumView(
        emails: string | string[],
        {
            permission,
            message,
            includeInviteMessage,
            isExternal,
            albumName,
        }: {
            permission?: DropdownButtonsNames.editPermission | DropdownButtonsNames.viewPermission;
            message?: string;
            includeInviteMessage?: boolean;
            isExternal?: boolean;
            albumName?: string;
        } = {}
    ) {
        const shareWith = typeof emails === 'string' ? [emails] : emails;
        await this.toolbar.click(ToolbarButtons.shareAlbum);

        await this.shareModal.waitForOpened();
        await this.shareModal.shareWithAddresses(shareWith, {
            permission,
            message,
            includeInviteMessage,
            isExternal,
            itemName: albumName,
        });
        if (albumName) {
            await this.notifications.verifyText(getItemSharedNotificationText(albumName));
        }
        await this.shareModal.close();
        await this.shareModal.waitForClosed();
    }

    async verifyInMainAlbumsTab() {
        await this.driver.expect.hidden(this.photosCard, { message: 'Should be in albums tab' });
    }

    async verifyInsideAlbumView(params: { empty: true; albumName: string } | { empty: false } = { empty: false }) {
        if (params.empty) {
            return this.verifyEmptyAlbumState(params.albumName);
        }
        await this.driver.expect.visible(this.photosCard.first(), { message: 'Should be inside album view' });
    }

    async deleteAlbum(
        params:
            | { from: 'album-view'; albumName?: string; isShared?: boolean; saveToLocalStream?: boolean }
            | { from: 'list-view'; albumName: string; isShared?: boolean; saveToLocalStream?: boolean }
    ) {
        if (params.from === 'list-view') {
            await this.selectAlbumOptions(params.albumName, AlbumOptions.delete);

            await this.deleteAlbumModal.submit();
            await this.deleteAlbumModal.waitForClosed();
            return;
        }

        await this.toolbar.click(ToolbarButtons.albumMoreOptions);
        await this.getDropdownOption(AlbumOptions.delete).click();

        await this.deleteAlbumModal.submit();
        await this.deleteAlbumModal.waitToFinishLoading();

        if (!params.isShared) {
            return this.deleteAlbumModal.waitForClosed();
        }

        await this.removePhotoFromAlbumModal.waitForOpened();

        if (params.saveToLocalStream) {
            await this.removePhotoFromAlbumModal.confirmButton.click();
        } else {
            await this.removePhotoFromAlbumModal.removeWithoutSaving.click();
        }

        await this.removePhotoFromAlbumModal.waitForClosed();
    }

    async renameAlbum(oldAlbumName: string, newAlbumName: string, submit: boolean = true) {
        await this.selectAlbumOptions(oldAlbumName, AlbumOptions.rename);

        await this.renameAlbumModal.waitForOpened();

        await this.renameAlbumModal.inputName(newAlbumName);

        if (submit) {
            await this.renameAlbumModal.submit();
        }
    }

    async tryRenameAlbum(oldAlbumName: string, newAlbumName: string) {
        await this.renameAlbum(oldAlbumName, newAlbumName, false);
    }

    override async verifyRenamedSuccess(oldName: string, newName: string) {
        await this.verifyAlbumsExist(newName);
        await this.verifyAlbumNotExists(oldName);
    }

    async selectAlbumViewOptions(option: AlbumViewOptions) {
        await this.toolbar.click(ToolbarButtons.albumMoreOptions);
        await this.getDropdownOption(option).click();

        if (option === AlbumViewOptions.leaveShare) {
            await this.leaveShareModal.waitForOpened();
        }
    }

    async verifyCoverSet(previousSrc?: string | null) {
        if (previousSrc) {
            await this.driver.expect.notAttribute(this.albumViewCoverImage, 'src', previousSrc, {
                message: 'Cover image src should have changed',
            });
        }
        return this.driver.expect.attribute(this.albumViewCoverImage, 'src', /^blob:/, {
            message: 'Should have album cover image loaded',
        });
    }

    async verifyCoverExists(exists: boolean = true) {
        if (exists) {
            await this.driver.expect.attribute(this.albumViewCoverImage, 'src', /.+/, {
                message: 'Album cover image should have attribute src',
                timeout: 1000 * 10,
            });
            await this.driver.expect.visible(this.albumViewCoverImage, {
                message: 'Album cover image should be present',
                timeout: 1000 * 10,
            });
        } else {
            await this.driver.expect.notAttribute(this.albumViewCoverImage, 'src', /.+/, {
                message: 'Album should not have cover image',
                timeout: 1000 * 10,
            });
        }
    }

    private getAlbumThumbnail(albumName: string) {
        return this.getAlbum(albumName).getByTestId('albums-card-thumbnail');
    }

    async verifyCoverSetInAlbumsView(albumName: string) {
        await this.goBackToAlbumsTabButton.click();

        await this.driver.expect.attribute(this.getAlbumThumbnail(albumName), 'src', /^blob:/, {
            message: 'Album cover image should be loaded',
            timeout: FIVE_SECONDS,
        });

        await this.openAlbum({ itemName: albumName });
    }

    async verifyCoverExistsInAlbumsView(albumName: string) {
        await this.driver.expect.attribute(this.getAlbumThumbnail(albumName), 'src', /.+/, {
            message: 'Album cover should have src attribute',
            timeout: FIVE_SECONDS,
        });
        await this.driver.expect.visible(this.getAlbumThumbnail(albumName), {
            message: 'Album cover should exist in albums view',
            timeout: FIVE_SECONDS,
        });

        await this.openAlbum({ itemName: albumName });
    }

    async setRandomImageAsGalleryCover() {
        const { actions } = this.driver;
        const photosCount = await actions.count(this.photosCard);
        // nosemgrep: rules_lgpl_javascript_crypto_rule-node-insecure-random-generator -- picks a test photo, not security-sensitive
        const rndInt = Math.floor(Math.random() * photosCount) + 0;

        const photoName =
            (await actions.getAttribute(this.photosCard.nth(rndInt).getByTestId('photos-card-thumbnail'), 'alt')) ||
            'empty';

        await this.selectPhotos(photoName);

        if (await this.toolbar.isButtonVisible(ToolbarButtons.setAlbumCoverPhoto)) {
            await this.setAlbumGalleryCover(photoName);
            return photoName;
        }
        let newPhotoIndex = 0;
        if (rndInt <= photosCount && rndInt != 0) {
            newPhotoIndex = rndInt - 1;
        } else {
            newPhotoIndex = rndInt + 1;
        }

        const newPhotoName =
            (await actions.getAttribute(
                this.photosCard.nth(newPhotoIndex).getByTestId('photos-card-thumbnail'),
                'alt'
            )) || 'empty';

        await this.selectPhotos(newPhotoName);
        await this.setAlbumGalleryCover(newPhotoName);

        return newPhotoName;
    }

    async setAlbumGalleryCover(photoName: string) {
        const previousCoverSrc = await this.driver.actions.getAttribute(this.albumViewCoverImage, 'src');

        await this.selectPhotos(photoName);
        await this.toolbar.click(ToolbarButtons.setAlbumCoverPhoto);

        return previousCoverSrc;
    }

    async verifyAlbumPhotoCount(count: number) {
        const verifyText = count === 1 ? `${count} item` : `${count} items`;
        await this.driver.expect.text(this.albumViewDateAndCount, new RegExp(escape(verifyText)), {
            message: `Album should have correct photo count "${count}" photos`,
            timeout: 30 * 1000,
        });
    }
}
