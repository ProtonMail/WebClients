import { BasePage } from './BasePage';
import { CancelAllTransfersModal } from './CancelAllTransfersModal';
import type { Notifications } from './Notifications';
import { ToolbarButtons } from './Toolbar';
import type { PageDriver } from './driver';

const commonButtons = {
    layout: [ToolbarButtons.layout],
    createButtons: [
        ToolbarButtons.createNewFolder,
        ToolbarButtons.createNewDocument,
        ToolbarButtons.uploadFile,
        ToolbarButtons.uploadFolder,
    ],
    detailsAndModify: [
        ToolbarButtons.details,
        ToolbarButtons.copy,
        ToolbarButtons.rename,
        ToolbarButtons.moveToTrash,
        ToolbarButtons.moveTo,
    ],
    fileActions: [ToolbarButtons.download, ToolbarButtons.preview],
};

const combineButtons = (...buttonArrays: ToolbarButtons[][]) => {
    return buttonArrays.flat();
};

export const MyFilesToolbarBtns = {
    nothingSelected: combineButtons(
        commonButtons.createButtons,
        [ToolbarButtons.shareLinkViaModal, ToolbarButtons.newSheet],
        commonButtons.layout
    ),

    folderNothingSelected: combineButtons(
        commonButtons.createButtons,
        [ToolbarButtons.shareLink, ToolbarButtons.newSheet],
        commonButtons.layout
    ),

    singleFileSelected: combineButtons(
        [ToolbarButtons.openInDocs],
        commonButtons.fileActions,
        [ToolbarButtons.shareLink],
        commonButtons.detailsAndModify,
        commonButtons.layout
    ),

    singleFileNonDocsSelected: combineButtons(
        commonButtons.fileActions,
        [ToolbarButtons.shareLink],
        commonButtons.detailsAndModify,
        commonButtons.layout
    ),

    singleSharedFileSelected: combineButtons(
        [ToolbarButtons.openInDocs, ToolbarButtons.shareLink],
        commonButtons.fileActions,
        commonButtons.detailsAndModify,
        commonButtons.layout
    ),

    singleSharedFolderSelected: combineButtons(
        [ToolbarButtons.download, ToolbarButtons.shareLink],
        commonButtons.detailsAndModify,
        commonButtons.layout
    ),

    singleFolderSelected: combineButtons(
        [ToolbarButtons.download, ToolbarButtons.shareLink],
        commonButtons.detailsAndModify,
        commonButtons.layout
    ),

    multipleItemsSelected: combineButtons(
        [ToolbarButtons.download],
        commonButtons.detailsAndModify.filter((btn) => btn !== ToolbarButtons.rename),
        commonButtons.layout
    ),
};

export class MyFilesPage extends BasePage {
    readonly cancelAllTransfersModal: CancelAllTransfersModal;

    constructor(driver: PageDriver, notifications: Notifications) {
        super(driver, notifications);

        this.cancelAllTransfersModal = new CancelAllTransfersModal(driver);

        // the root empty view no longer renders the `figure` wrapper the base locator relies on,
        // and the test id is set on both the root and the in-folder empty views
        this.emptyListPlaceholder = driver.root.getByTestId('my-files-empty-placeholder');
    }

    async closeModals() {
        // Finds the text 'close' and clicks it
        await this.driver.root.getByText('close').click();
    }

    async tryCreateFolder(folderName: string) {
        await this.toolbar.click(ToolbarButtons.createNewFolder);
        await this.createFolderModal.fillNameInput(folderName);
        await this.createFolderModal.submit();
    }

    async initiateDownload(...itemNames: string[]) {
        await this.fileBrowser.selectItems(...itemNames);
        await this.toolbar.click(ToolbarButtons.download);
        await this.fileBrowser.deselectItems(...itemNames);
    }

    async moveItemsToTrash(...itemNames: string[]) {
        for (var item of itemNames) {
            await this.fileBrowser.getItem(item);
            await this.fileBrowser.selectItems(item);
        }
        await this.toolbar.click(ToolbarButtons.moveToTrash);
    }

    /**
     * Verify that a newly created sheet appears in the file browser
     */
    async verifyNewSheetAppears(sheetTitle: string) {
        await this.fileBrowser.verifyItemsExist(sheetTitle);
    }

    /**
     * Verify that a newly created document appears in the file browser
     */
    async verifyNewDocumentAppears(docTitle: string) {
        await this.fileBrowser.verifyItemsExist(docTitle);
    }
}
