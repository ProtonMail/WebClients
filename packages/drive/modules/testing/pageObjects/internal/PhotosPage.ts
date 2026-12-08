import { AddPhotosToAlbumModal } from './AddPhotosToAlbumModal';
import type { AlbumTags } from './AlbumsPage';
import { BasePage } from './BasePage';
import type { Notifications } from './Notifications';
import { DropdownButtonsNames } from './ShareModal';
import { ToolbarButtons } from './Toolbar';
import {
    MobileApps,
    NotificationsText,
    PHOTOS,
    WAIT_FOR_EVENT_LOOP,
    getItemSharedNotificationText,
    getPhotosAddedToAlbumNotificationText,
} from './constants';
import type { PageDriver, PageLocator } from './driver';
import { callForEachScrollablePage, resetScroll, scrollIntoViewHelper } from './scroll';

export enum PhotoTags {
    all = 'All',
    faves = 'Favorites',
    // screenShot = 'Screenshots',
    video = 'Videos',
    live = 'Live Photos',
    // selfie = 'Selfies',
    // portrait = 'Portraits',
    burst = 'Bursts',
    // panorama = 'Panoramas',
    raw = 'RAW',
    // next = 'Display next',
    // prev = 'Display previous',
}

export const PhotosToolbarBtns = {
    nothingSelected: [ToolbarButtons.uploadPhoto, ToolbarButtons.albumsTab, ToolbarButtons.photosTab],
    singlePhotoSelected: [
        ToolbarButtons.uploadPhoto,
        ToolbarButtons.preview,
        ToolbarButtons.download,
        ToolbarButtons.shareLink,
        ToolbarButtons.details,
        ToolbarButtons.moveToTrash,
    ],
    multiplePhotosSelected: [
        ToolbarButtons.uploadPhoto,
        ToolbarButtons.download,
        ToolbarButtons.details,
        ToolbarButtons.moveToTrash,
    ],
};

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export class PhotosPage extends BasePage {
    private readonly addPhotosToAlbumModal: AddPhotosToAlbumModal;

    readonly month: PageLocator;
    readonly monthCheckBox: PageLocator;
    readonly photosThumbnail: PageLocator;
    readonly photosCard: PageLocator;
    readonly photoCardCheckbox: PageLocator;
    protected scrollContainer: PageLocator;
    readonly clearSelection: PageLocator;
    readonly toolbarCountSelection: PageLocator;

    readonly mobileApps: PageLocator;
    protected readonly mainPhotosUploadButton: PageLocator;

    readonly androidThumbnail: PageLocator;
    readonly iosThumbnail: PageLocator;

    readonly photosRestoreBanner: PageLocator;
    readonly startPhotosRestoreButton: PageLocator;
    readonly closeRecoveryBannerButton: PageLocator;

    protected readonly filterToolbar: PageLocator;
    protected readonly previewNextFiltersButton: PageLocator;
    protected readonly previewPreviousFiltersButton: PageLocator;

    protected readonly getSpecificPhotoCardLocator: (photoName: string) => Promise<PageLocator> = async (
        photoName: string
    ) => {
        const photoLocator = await this.getPhotoByName(photoName);
        return this.driver.actions.has(this.photosCard, photoLocator);
    };

    constructor(driver: PageDriver, notifications: Notifications) {
        super(driver, notifications);
        const { root, actions } = driver;

        this.addPhotosToAlbumModal = new AddPhotosToAlbumModal(driver);

        this.month = root.getByTestId('month-text');
        this.monthCheckBox = root.getByTestId('photos-group-checkbox');
        this.photosCard = root.getByTestId('photos-card');
        this.photosThumbnail = root.getByTestId('photos-card-thumbnail');
        this.photoCardCheckbox = root.getByTestId('photos-card-checkbox');
        this.scrollContainer = actions.css(root, '.photos-grid-container-left');
        this.clearSelection = root.getByTestId('toolbar-clear-selection');
        this.toolbarCountSelection = root.getByTestId('photos-selected-count');

        this.mobileApps = root.getByTestId('photos-empty-page:mobile-apps');
        this.mainPhotosUploadButton = root.getByTestId('main-photos-upload');
        this.androidThumbnail = actions.getByAltText(this.mobileApps, 'Proton Drive on Play Store');
        this.iosThumbnail = actions.getByAltText(this.mobileApps, 'Proton Drive on App Store');

        this.photosRestoreBanner = root.getByRole('alert').filter({ hasText: 'Photos' });
        this.startPhotosRestoreButton = this.photosRestoreBanner.getByRole('button', { name: 'Start' });
        this.closeRecoveryBannerButton = this.photosRestoreBanner.getByRole('button', { name: 'OK' });

        this.filterToolbar = root.getByTestId('uncontained-wrapper');
        this.previewNextFiltersButton = root.getByRole('button', { name: 'Display next', exact: true });
        this.previewPreviousFiltersButton = root.getByRole('button', {
            name: 'Display previous',
            exact: true,
        });
    }

    /** The UI part of the e2e `hasMounted`, once the app has loaded. */
    async hasMounted({ empty }: { empty?: boolean } = {}) {
        await this.toolbar.waitForPhotosButton();
        await this.toolbar.verifyTabSelected('Photos');

        // do not load thumbnails if we explicitly state that the page is empty
        // or the main upload button is visible.
        // trying to load thumbnails will fail on scroll
        if (empty || (await this.driver.actions.isVisible(this.mainPhotosUploadButton))) {
            await this.driver.expect.visible(this.mainPhotosUploadButton, {
                message: 'Upload button should be visible',
            });
            await this.toolbar.verifyAlbumsTabVisible();
            return;
        }

        await this.waitUntilThumbnailsAreLoaded();
        await this.dismissSpotlight();
    }

    async selectPhotos(...photosName: string[] | { name: string }[]) {
        for (const item of photosName) {
            const photo = typeof item === 'string' ? item : item.name;
            const photoLocator = await this.getSpecificPhotoCardLocator(photo);
            const element = photoLocator.getByTestId('photos-card-checkbox');

            await this.driver.actions.dispatchClick(element);
            await this.driver.expect.checked(element, true, { message: `Photo "${item}" should be selected` });
        }
    }

    async addPhotosToAlbumPhotosTab({
        photos,
        albumName,
        existing,
    }: {
        photos: string | string[];
        albumName: string;
        existing: boolean;
    }) {
        const items = typeof photos === 'string' ? [photos] : photos;
        await this.selectPhotos(...items);

        await this.toolbar.click(ToolbarButtons.addPhotoToAlbum);
        await this.addPhotosToAlbumModal.waitForOpened();

        const createAlbum = await this.addPhotosToAlbumModal.selectAlbum({ albumName, existing });
        if (!existing && createAlbum) {
            await createAlbum.inputName(albumName);
            await createAlbum.submit();
            await createAlbum.waitForClosed();
        } else {
            await this.addPhotosToAlbumModal.waitToFinishLoading();
            await this.addPhotosToAlbumModal.waitForClosed();
        }
    }

    async sharePhotosToUser({
        photos,
        albumName,
        existing,
        emails,
        external,
        permission = DropdownButtonsNames.editPermission,
    }: {
        photos: string | string[];
        albumName: string;
        existing: boolean;
        emails: string | string[];
        external?: boolean;
        permission?: DropdownButtonsNames.editPermission | DropdownButtonsNames.viewPermission;
    }) {
        const items = typeof photos === 'string' ? [photos] : photos;
        const users = typeof emails === 'string' ? [emails] : emails;
        const itemsMultiple = items.length > 1;

        await this.selectPhotos(...items);

        await this.toolbar.click(itemsMultiple ? ToolbarButtons.albumShareMultiple : ToolbarButtons.shareLink);
        if (!itemsMultiple) {
            await this.shareModal.shareWithAddresses(users, {
                isExternal: external,
                permission,
                itemName: items[0],
            });
            await this.notifications.verifyText(getItemSharedNotificationText(items[0]));
            await this.shareModal.close();

            return;
        }

        await this.addPhotosToAlbumModal.waitForOpened();

        const createAlbum = await this.addPhotosToAlbumModal.selectAlbum({ albumName, existing });
        if (!existing && createAlbum) {
            await createAlbum.inputName(albumName);
            await createAlbum.submit();
            await this.notifications.verifySuccessText(`"${albumName}" ${NotificationsText.successCreate}`);
            await this.notifications.verifyText(getPhotosAddedToAlbumNotificationText(photos.length, albumName));
            await createAlbum.waitToFinishLoading();
        } else {
            await this.addPhotosToAlbumModal.waitToFinishLoading();
        }

        await this.fileBrowser.waitToFinishLoading();

        await this.shareModal.waitForOpened();

        await this.shareModal.shareWithAddresses(users, {
            isExternal: external,
            permission,
            itemName: albumName,
        });
        await this.notifications.verifyText(getItemSharedNotificationText(albumName));
        await this.shareModal.close();
    }

    async deselectPhotos(...photosName: string[]) {
        for (const photo of photosName) {
            const photoLocator = await this.getSpecificPhotoCardLocator(photo);
            const element = photoLocator.getByTestId('photos-card-checkbox');

            await this.driver.actions.setChecked(element, false);
            await this.driver.expect.checked(element, false, { message: `Photo "${photo}" should be deselected` });
        }
    }

    async getFavoriteButton(photoName: string, favored: boolean = true) {
        const photoLocator = await this.getSpecificPhotoCardLocator(photoName);
        return (
            this.driver.actions
                // getByRole('button') doesn't find the element, not sure why
                // can be substituted with getByRole('button', { name: 'Mark as favorite', pressed: favored })
                // where `favored` is a parameter from the function
                .css(photoLocator, 'button')
                .filter({ hasText: favored ? 'Remove from favorites' : 'Mark as favorite' })
        );
    }

    async markPhotoFavorite(photoName: string) {
        const favButton = await this.getFavoriteButton(photoName, false);
        await this.driver.actions.dispatchClick(favButton);
    }

    async verifyPhotoFavored(photoName: string, favored: boolean) {
        const heartButton = await this.getFavoriteButton(photoName, favored);
        const message = 'Heart button should be visible';
        if (favored) {
            await this.driver.expect.visible(heartButton, { message });
        } else {
            await this.driver.expect.hidden(heartButton, { message });
        }
        await this.driver.expect.attribute(heartButton, 'aria-pressed', `${favored}`, {
            message: `Heart button should have area-pressed set to ${favored ? 'favored' : 'not favored'}`,
        });
    }

    async verifyVideoInfoImageVisible(photoName: string, visible: boolean) {
        const photoLocator = await this.getSpecificPhotoCardLocator(photoName);
        const videoInfo = this.driver.actions.css(photoLocator, '.photos-card-video-info');
        const message = 'Video info should be visible';
        if (visible) {
            await this.driver.expect.visible(videoInfo, { message });
        } else {
            await this.driver.expect.hidden(videoInfo, { message });
        }
    }

    private getFilter(filterName: PhotoTags | AlbumTags, pressed?: boolean) {
        return this.filterToolbar.getByRole('button', { name: filterName, exact: true, pressed });
    }

    async selectFiltering(filterBy: PhotoTags | AlbumTags) {
        const filter = this.getFilter(filterBy);
        const { actions } = this.driver;

        // return if the filtering is already selected
        if (await actions.isVisible(this.getFilter(filterBy, true))) {
            return;
        }

        // if not visible scroll left/right until it pops up
        if (!(await actions.isVisible(filter))) {
            if (await actions.isVisible(this.previewNextFiltersButton)) {
                await this.previewNextFiltersButton.click();
            } else {
                await this.previewPreviousFiltersButton.click();
            }
            await this.driver.expect.visible(filter, { message: `Filter ${filterBy} should be visible` });
        }

        await filter.click();
        await this.verifySelectedFiltering(filterBy, true);
    }

    async verifySelectedFiltering(filter: PhotoTags | AlbumTags, selected: boolean = true) {
        await this.driver.expect.visible(this.getFilter(filter, selected), {
            message: `Filter "${filter}" should be ${selected ? 'selected' : 'not selected'}`,
        });
    }

    async verifyAvailableFiltering() {
        const filters = Object.values(PhotoTags);
        for (const filter of filters) {
            // ignore navigation buttons
            if (filter.includes('Display')) {
                continue;
            }

            const currentFilter = this.filterToolbar.getByRole('button', { name: filter });
            await this.driver.expect.visible(currentFilter, { message: `Should have available filtering ${filter}` });
        }
    }

    async verifyEmptyPageAppsButtons() {
        const { actions, expect } = this.driver;
        await expect.attribute(actions.css(this.mobileApps, 'a').first(), 'href', MobileApps.DRIVE_ANDROID_APP, {
            message: 'Should have Android app download button',
        });
        await expect.attribute(actions.css(this.mobileApps, 'a').last(), 'href', MobileApps.DRIVE_IOS_APP, {
            message: 'Should have iOS app download button',
        });

        await expect.attribute(this.androidThumbnail, 'src', new RegExp('play-store'), {
            message: 'Should have Android app download button thumbnail',
        });
        await expect.attribute(this.iosThumbnail, 'src', new RegExp('app-store'), {
            message: 'Should have iOS app download button thumbnail',
        });
    }

    /**
     * get the correct photo name depending on whether it's seeded or uploaded
     * @param photoName
     * @returns the exact photo locator
     */
    async getPhotoByName(photoName: string) {
        const regex = new RegExp(photoName);
        const { root, actions } = this.driver;

        // A card shows either its thumbnail or, until it has one, a placeholder: match both, so a locator taken before
        // the thumbnail loads still finds the card after.
        const thumbnailPhoto = actions.getByAltText(root, regex);
        const noThumbnailPhoto = root.getByTestId(regex);
        return actions.or(thumbnailPhoto, noThumbnailPhoto).first();
    }

    async scrollIntoView(item: PageLocator) {
        await scrollIntoViewHelper(this.driver, item, this.scrollContainer, async () => {
            // we need to wait for thumbnails to load here as each scroll can reset the thumbnails
            // since the photos are generated dynamically as we scroll through the page
            await this.waitForThumbnailsToLoad();
        });
    }

    async waitUntilThumbnailsAreLoaded() {
        await callForEachScrollablePage(this.driver, this.scrollContainer, async () => {
            await this.waitForThumbnailsToLoad();
        });

        await resetScroll(this.driver, this.scrollContainer);
    }

    async waitForThumbnailsToLoad() {
        const { root, actions } = this.driver;
        const loadingThumbnails = actions.or(
            actions.css(root, '.photos-card--loading'),
            actions.css(root, '.albums-card--loading')
        );

        const count = await actions.count(loadingThumbnails);
        for (let i = 0; i < count; i++) {
            await this.driver.expect.attached(loadingThumbnails.nth(i), false, {
                message: 'Thumbnails should be loaded',
                timeout: WAIT_FOR_EVENT_LOOP,
            });
        }
    }

    async verifyMonths(months: string[]) {
        await this.driver.expect.visible(this.month.first(), { message: 'First month should be visible' });
        for (let i = 0; i < months.length; i++) {
            await this.scrollIntoView(this.month.nth(i));
            // the whole text, ignoring the case
            await this.driver.expect.text(this.month.nth(i), new RegExp(`^\\s*${escape(months[i])}\\s*$`, 'i'), {
                message: `Months should have the correct date "${months[i]}"`,
            });
        }
    }

    async verifyPhotosExist({
        exists = true,
        photoNames,
        hasThumbnail = true,
    }: {
        exists?: boolean;
        photoNames: string | string[];
        hasThumbnail?: boolean;
    }) {
        const photos = Array.isArray(photoNames) ? photoNames : [photoNames];
        const { actions, expect } = this.driver;
        await this.waitUntilThumbnailsAreLoaded();
        for (const name of photos) {
            if (exists) {
                const photo = await this.getPhotoByName(name);
                await this.scrollIntoView(photo);
                await expect.attached(photo, true, { message: `Photo "${name}" should be attached` });

                if (
                    hasThumbnail &&
                    !(await actions.isVisible(actions.css(actions.css(photo, '..'), '.photos-card-thumbnail--empty')))
                ) {
                    await this.fileBrowser.verifyThumbnail(photo);
                }
            } else {
                const photo = await this.getPhotoByName(name);
                await callForEachScrollablePage(this.driver, this.scrollContainer, async () => {
                    await this.waitForThumbnailsToLoad();
                    await expect.hidden(photo, { message: `Photo "${name}" should be detached` });
                });
            }
        }
    }

    async verifyInitialRecoveryBannerState() {
        await this.driver.expect.visible(this.photosRestoreBanner, {
            message: 'Photos restore button should be visible',
        });
        await this.driver.expect.text(this.photosRestoreBanner, 'Restore PhotosStart', {
            message: 'Photos restore button should have available restore text',
        });
    }

    async startPhotosRecovery() {
        await this.startPhotosRestoreButton.click();
        await this.driver.expect.text(
            this.photosRestoreBanner,
            new RegExp(escape('Restoring Photos... Please keep the tab open')),
            { message: 'Photos restore banner should contain in progress text' }
        );
        await this.fileBrowser.waitToFinishLoading();
    }

    async verifyCompletedRecoveryBannerState() {
        await this.driver.expect.text(this.photosRestoreBanner, 'Photos have been successfully recovered.OK', {
            message: 'Photos restore button should contain completed text',
        });
    }

    async closeRecoveryBanner() {
        await this.closeRecoveryBannerButton.click();
        await this.driver.expect.hidden(this.photosRestoreBanner, { message: 'Banner should be removed' });
    }

    async openPhotoPreview(photoName: string) {
        const photoLocator = await this.getPhotoByName(photoName);
        await photoLocator.click();
    }

    async selectMonthGroup(monthName: string, { select = true }: { select?: boolean } = {}) {
        const checkbox = this.month.filter({ hasText: monthName }).getByTestId('photos-group-checkbox').nth(0);

        await this.scrollIntoView(checkbox);
        await this.driver.expect.attached(checkbox, true, {
            message: 'Checkbox should be visible for selecting month',
        });

        await this.driver.actions.setChecked(checkbox, select);
        await this.driver.expect.checked(checkbox, select, {
            message: `Month ${monthName} should "${select ? 'be selected' : 'not be selected'}`,
        });
    }

    async deselectMonthGroup(monthName: string) {
        await this.selectMonthGroup(monthName, { select: false });
    }

    async verifyPhotoIsSelected(photoName: string) {
        const photo = await this.getPhotoByName(photoName);
        const { actions, expect } = this.driver;

        await this.scrollIntoView(photo);
        await expect.attached(photo, true, { message: 'Photo should be attached' });

        const container = actions.has(this.photosCard, photo).first();
        await expect.attached(container, true, { message: 'Initial element should be attached' });
        await expect.attribute(container, 'class', /photos-card--selected/, { message: 'Photo should be selected' });
    }

    /** To be used only with preSeeded photos */
    async verifySelectedPhotosGroup(photosInMonth: string[]) {
        const { root, actions, expect } = this.driver;
        const selected = actions.css(root, '.photos-card--selected');
        const selectedCount = await actions.count(selected);

        for (var i = 0; i < selectedCount; i++) {
            const thumbnail = selected.nth(i).getByTestId('photos-card-thumbnail');

            await expect.checked(selected.nth(i).getByRole('checkbox'), true, { message: `Photo  should be checked` });

            // handle no thumbnail photos
            if (!(await actions.isVisible(thumbnail))) {
                await expect.attribute(
                    actions.css(selected.nth(i), '.photos-card-thumbnail--empty'),
                    'data-testid',
                    new RegExp(photosInMonth[i]),
                    { message: `Check for no thumbnail photo "${photosInMonth[i]}" is checked` }
                );
                continue;
            }

            await expect.attribute(thumbnail, 'alt', new RegExp(photosInMonth[i]), {
                message: `Photo ${photosInMonth[i]} should have correct attribute`,
            });
        }

        await expect.visible(this.toolbarCountSelection, { message: 'Count selection should be visible' });
        await expect.text(this.toolbarCountSelection, new RegExp(escape(`${photosInMonth.length}`)), {
            message: `Photos count should be ${photosInMonth.length}`,
        });
        if (selectedCount !== photosInMonth.length) {
            throw new Error(
                `Selected and photos in month should match: ${selectedCount} selected, ${photosInMonth.length} expected`
            );
        }
    }

    async verifyDeselectedPhotos() {
        const { root, actions, expect } = this.driver;
        const nonSelectedPhotos = this.photoCardCheckbox.getByRole('checkbox');
        const count = await actions.count(nonSelectedPhotos);

        for (let i = 0; i < count; i++) {
            await expect.checked(nonSelectedPhotos.nth(i), false, { message: `Photo ${i} should not be checked` });
        }

        await expect.hidden(actions.css(root, '.photos-card--selected'), {
            message: 'There should be no selected photos',
        });
        await expect.visible(root.getByRole('main').getByText(PHOTOS, { exact: true }), {
            message: 'Photos tab should be visible',
        });
    }
}
