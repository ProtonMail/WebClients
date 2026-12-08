import { BaseModal } from './BaseModal';
import { BasePage, performActionUsingComponent } from './BasePage';
import { ContextMenuButtons } from './ContextMenu';
import { LeaveShareModal } from './LeaveShareModal';
import type { Notifications } from './Notifications';
import { RemoveBookmarkModal } from './RemoveBookmarkModal';
import { ToolbarButtons } from './Toolbar';
import { NotificationsText, Section, type UsingComponent, WAIT_FOR_SHARE_LOAD } from './constants';
import type { PageDriver, PageLocator } from './driver';

export const SharedWithMeBtns = {
    nothingSelected: [ToolbarButtons.layout],
    singleAcceptedFileSelected: [
        ToolbarButtons.preview,
        ToolbarButtons.download,
        ToolbarButtons.details,
        ToolbarButtons.copy,
        ToolbarButtons.leaveShare,
        ToolbarButtons.layout,
    ],
    multipleAcceptedFilesSelected: [
        ToolbarButtons.download,
        ToolbarButtons.details,
        ToolbarButtons.layout,
        ToolbarButtons.copy,
    ],
    singleAcceptedFolderSelected: [
        ToolbarButtons.download,
        ToolbarButtons.details,
        ToolbarButtons.copy,
        ToolbarButtons.leaveShare,
        ToolbarButtons.shareLink,
        ToolbarButtons.layout,
    ],
    singleAcceptedAlbumSelected: [
        ToolbarButtons.details,
        ToolbarButtons.leaveShare,
        ToolbarButtons.reportAbuse,
        ToolbarButtons.layout,
    ],
    multipleAcceptedFoldersSelected: [
        ToolbarButtons.download,
        ToolbarButtons.details,
        ToolbarButtons.layout,
        ToolbarButtons.copy,
    ],
    singleBookmarkSelected: [ToolbarButtons.openBookmark, ToolbarButtons.removeBookmark, ToolbarButtons.layout],
    multipleBookmarksSelected: [ToolbarButtons.removeBookmark, ToolbarButtons.layout],
    insideEditPermissionsFolder: [
        ToolbarButtons.createNewFolder,
        ToolbarButtons.createNewDocument,
        ToolbarButtons.uploadFolder,
        ToolbarButtons.uploadFile,
        ToolbarButtons.shareLinkViaModal,
        ToolbarButtons.layout,
        ToolbarButtons.newSheet,
    ],
    insideViewPermissionsFolder: [ToolbarButtons.layout],
};

export class SharedWithMePage extends BasePage {
    readonly leaveShareModal: LeaveShareModal;
    readonly removeBookmarkModal: RemoveBookmarkModal;
    readonly declineInviteModal: BaseModal;

    readonly sharedBy: PageLocator;
    readonly noAccessPlaceholder: PageLocator;

    constructor(driver: PageDriver, notifications: Notifications) {
        super(driver, notifications);

        this.leaveShareModal = new LeaveShareModal(driver);
        this.removeBookmarkModal = new RemoveBookmarkModal(driver);
        this.declineInviteModal = new BaseModal(driver);

        this.sharedBy = driver.root.getByTestId('column-shared-by');
        this.noAccessPlaceholder = driver.root.getByTestId('no-access-placeholder');
    }

    async acceptInvite(itemName: string) {
        const fileRow = await this.fileBrowser.getItem(itemName);
        await fileRow.getByTestId('share-accept-button').click();
        await this.notifications.verifySuccessText(NotificationsText.successShareInviteAccepted);
        await this.fileBrowser.waitToFinishLoading();
    }

    async declineInvite(itemName: string) {
        const fileRow = await this.fileBrowser.getItem(itemName);
        await fileRow.getByTestId('share-decline-button').click();
        await this.declineInviteModal.confirm();
        await this.notifications.verifyText(NotificationsText.successShareInviteDeclined);
    }

    async verifySharedBy(itemName: string, email: string) {
        const fileRow = await this.fileBrowser.getItem(itemName);
        await this.driver.expect.text(
            this.driver.actions.css(fileRow.getByTestId('column-shared-by'), 'span').last(),
            email,
            {
                message: `Should have correct shared by email set to ${email}`,
                timeout: WAIT_FOR_SHARE_LOAD,
            }
        );
    }

    async verifyNoAccessPlaceholderVisible() {
        await this.driver.expect.visible(this.noAccessPlaceholder);
    }

    async leaveShare(itemName: string, usingComponent: UsingComponent = Section.toolbar) {
        await performActionUsingComponent(usingComponent, {
            toolbar: async () => {
                await this.fileBrowser.selectItems(itemName);
                await this.toolbar.click(ToolbarButtons.leaveShare);
            },
            context: async () => {
                await this.fileBrowser.openContextMenu(itemName);
                await this.contextMenu.leaveShare();
            },
        });
        await this.leaveShareModal.verifyModalTexts();

        await this.leaveShareModal.confirm();
        await this.leaveShareModal.waitForClosed();

        await this.notifications.verifySuccessText(NotificationsText.successLeaveShare);

        await this.fileBrowser.verifyItemsNotExist(itemName);
    }

    async openBookmark(itemName: string, usingComponent: UsingComponent = Section.toolbar) {
        await performActionUsingComponent(usingComponent, {
            toolbar: async () => {
                await this.fileBrowser.selectItems(itemName);
                await this.toolbar.click(ToolbarButtons.openBookmark);
            },
            context: async () => {
                await this.fileBrowser.openContextMenu(itemName);
                await this.contextMenu.click(ContextMenuButtons.openBookmark);
            },
        });
    }

    async verifyAllRemoveBookmarkActions(itemName: string) {
        await this.fileBrowser.selectItems(itemName);
        await this.toolbar.click(ToolbarButtons.removeBookmark);
        await this.removeBookmarkModal.close();

        await this.fileBrowser.openContextMenu(itemName);
        await this.contextMenu.click(ContextMenuButtons.removeBookmark);
        await this.removeBookmarkModal.close();
    }

    async removeBookmarks(...itemNames: string[]) {
        await this.fileBrowser.selectItems(...itemNames);
        await this.toolbar.click(ToolbarButtons.removeBookmark);

        await this.removeBookmarkModal.confirm();
        await this.removeBookmarkModal.waitForClosed();
        await this.fileBrowser.verifyItemsNotExist(...itemNames);
    }
}
