import { BasePage } from './BasePage';
import { EmptyTrashModal } from './EmptyTrashModal';
import { EmptyTrashNotification } from './EmptyTrashNotification';
import type { Notifications } from './Notifications';
import { PermanentlyDeleteModal } from './PermanentlyDeleteModal';
import { RestoreModal } from './RestoreModal';
import { ToolbarButtons } from './Toolbar';
import type { PageDriver } from './driver';

const createTrashToolbarBtns = () => {
    const singleFolderSelected = [
        ToolbarButtons.details,
        ToolbarButtons.restore,
        ToolbarButtons.permanentlyDelete,
        ToolbarButtons.layout,
    ];

    return {
        nothingSelected: [ToolbarButtons.layout],
        singleFileSelected: [
            ToolbarButtons.preview,
            ToolbarButtons.download,
            ToolbarButtons.details,
            ToolbarButtons.restore,
            ToolbarButtons.permanentlyDelete,
            ToolbarButtons.layout,
        ],
        singleFolderSelected,
        multipleItemsSelected: singleFolderSelected,
    };
};

export const TrashToolbarBtns = createTrashToolbarBtns();

export class TrashPage extends BasePage {
    readonly emptyTrashNotification: EmptyTrashNotification;
    readonly emptyTrashModal: EmptyTrashModal;
    readonly permanentlyDeleteModal: PermanentlyDeleteModal;
    readonly restoreModal: RestoreModal;

    constructor(driver: PageDriver, notifications: Notifications) {
        super(driver, notifications);

        this.restoreModal = new RestoreModal(driver);
        this.emptyTrashNotification = new EmptyTrashNotification(driver);
        this.emptyTrashModal = new EmptyTrashModal(driver);
        this.permanentlyDeleteModal = new PermanentlyDeleteModal(driver);
    }

    isEmptyTrashButtonDisabled() {
        return this.emptyTrashNotification.verifyEmptyTrashDisabled();
    }

    async restoreFiles(...fileNames: string[]) {
        await this.fileBrowser.selectItems(...fileNames);
        await this.restoreModal.restoreSelected();
    }
}
