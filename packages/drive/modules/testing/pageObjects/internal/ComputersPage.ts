import { BasePage } from './BasePage';
import { ContextMenuButtons } from './ContextMenu';
import { MyFilesToolbarBtns } from './MyFilesPage';
import type { Notifications } from './Notifications';
import { ToolbarButtons } from './Toolbar';
import type { PageDriver, PageLocator } from './driver';

export const ComputersToolbarBtns = {
    syncDeviceInFolderNothingSelected: [
        ToolbarButtons.createNewFolder,
        ToolbarButtons.uploadFile,
        ToolbarButtons.uploadFolder,
        ToolbarButtons.shareLink,
        ToolbarButtons.layout,
    ],
    syncDeviceInFolderSingleFileSelected: MyFilesToolbarBtns.singleFileSelected,
    devicesInFolderMultipleSelected: MyFilesToolbarBtns.multipleItemsSelected,
    devicesUpload: [ToolbarButtons.layout],
    devicesRootUpload: [ToolbarButtons.shareLinkViaModal, ToolbarButtons.layout],
    singleDeviceSelected: [ToolbarButtons.rename, ToolbarButtons.permanentlyDelete, ToolbarButtons.layout],
    nothingSelected: [ToolbarButtons.shareLinkViaModal, ToolbarButtons.layout],
    devicesFolderSelected: [
        ToolbarButtons.download,
        ToolbarButtons.shareLink,
        ToolbarButtons.details,
        ToolbarButtons.moveToTrash,
        ToolbarButtons.layout,
        ToolbarButtons.copy,
    ],
};

export class ComputersPage extends BasePage {
    readonly header: PageLocator;
    readonly mainWindowsButton: PageLocator;
    readonly mainWindowsARMButton: PageLocator;
    readonly mainMacOsButton: PageLocator;
    readonly dropDownWindowsApp: PageLocator;
    readonly dropDownWindowsARMApp: PageLocator;
    readonly dropDownMacOsApp: PageLocator;

    constructor(driver: PageDriver, notifications: Notifications) {
        super(driver, notifications);

        this.header = driver.actions.css(driver.root, '.section--header');

        this.mainWindowsButton = this.emptyListPlaceholder.getByRole('button', {
            name: 'Download Windows app',
            exact: true,
        });

        this.mainWindowsARMButton = this.emptyListPlaceholder.getByRole('button', {
            name: 'Download Windows ARM app',
            exact: true,
        });

        this.mainMacOsButton = this.emptyListPlaceholder.getByRole('button').filter({ hasText: 'Download macOS app' });
        this.dropDownWindowsApp = driver.actions
            .css(driver.root, '.dropdown-content')
            .getByRole('button', { name: 'Windows', exact: true });
        this.dropDownWindowsARMApp = driver.actions
            .css(driver.root, '.dropdown-content')
            .getByRole('button', { name: 'Windows ARM', exact: true });
        this.dropDownMacOsApp = driver.actions
            .css(driver.root, '.dropdown-content')
            .getByRole('button')
            .filter({ hasText: 'macOS' });
    }

    async removeDevice(deviceName: string) {
        await this.fileBrowser.openContextMenu(deviceName);
        await this.contextMenu.click(ContextMenuButtons.remove);
    }
}
