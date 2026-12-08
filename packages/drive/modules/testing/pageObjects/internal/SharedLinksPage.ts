import { BasePage } from './BasePage';
import type { Notifications } from './Notifications';
import { ShareLinkModal } from './ShareLinkModal';
import { StopSharingModal } from './StopSharingModal';
import { ToolbarButtons } from './Toolbar';
import { ShareModalText, WAIT_FOR_SHARE_LOAD } from './constants';
import type { PageDriver } from './driver';

export const SharedToolbarBtns = {
    nothingSelected: [ToolbarButtons.shareLinkViaModal, ToolbarButtons.layout],
    singleFileSelected: [
        ToolbarButtons.preview,
        ToolbarButtons.openInDocs,
        ToolbarButtons.download,
        ToolbarButtons.rename,
        ToolbarButtons.details,
        ToolbarButtons.stopShare,
        ToolbarButtons.shareLink,
        ToolbarButtons.layout,
    ],
    singleFolderSelected: [
        ToolbarButtons.download,
        ToolbarButtons.rename,
        ToolbarButtons.details,
        ToolbarButtons.shareLink,
        ToolbarButtons.stopShare,
        ToolbarButtons.layout,
    ],
    singleAlbumSelected: [
        ToolbarButtons.rename,
        ToolbarButtons.details,
        ToolbarButtons.shareLink,
        ToolbarButtons.stopShare,
        ToolbarButtons.layout,
    ],
    multipleFilesSelected: [
        ToolbarButtons.download,
        ToolbarButtons.details,
        // ToolbarButtons.stopShareLink,  // TODO: Uncomment this when multiple items stop sharing will be implemented
        ToolbarButtons.layout,
    ],
};

export class SharedLinksPage extends BasePage {
    readonly shareLinkModal: ShareLinkModal;
    readonly stopSharingModal: StopSharingModal;

    constructor(driver: PageDriver, notifications: Notifications) {
        super(driver, notifications);

        this.shareLinkModal = new ShareLinkModal(driver);
        this.stopSharingModal = new StopSharingModal(driver);
    }

    async shareLinkFromModal({
        itemPath,
        location = 'My files',
    }: {
        itemPath: string[];
        location?: 'My files' | 'Computers';
    }) {
        await this.toolbar.click(ToolbarButtons.shareLinkViaModal);
        await this.shareLinkModal.waitForOpened(WAIT_FOR_SHARE_LOAD);
        await this.shareLinkModal.selectFile({ path: itemPath, root: location });
        await this.shareLinkModal.submit();
        await this.shareModal.waitToFinishLoading();
        await this.shareModal.verifyHeaderText(`${ShareModalText.header} "${itemPath[itemPath.length - 1]}"`);
        await this.shareModal.toggleShareWithAnyone();
        await this.shareModal.close();
        await this.shareModal.waitForClosed();
    }

    async manageLink(itemName: string) {
        await this.fileBrowser.selectItems(itemName);
        await this.toolbar.click(ToolbarButtons.shareLink);
        await this.fileBrowser.waitToFinishLoading();
    }

    async verifyShareLinkSame(shareLink: string) {
        // the input `getLink` reads, checked with a wait
        await this.driver.expect.value(this.shareModal.shareWithAnyoneUrl, shareLink);
    }

    async verifyNumberOfDownloads(fileName: string, downloadsCount: string) {
        const itemRow = await this.fileBrowser.getItem(fileName);

        const numberOfDownloads = itemRow.getByTestId('column-num-accesses');

        await this.driver.expect.text(numberOfDownloads, downloadsCount, {
            message: `Number of downloads should be ${downloadsCount}`,
        });
    }
}
