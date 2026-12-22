import { ContextMenu, ContextMenuButtons } from './ContextMenu';
import { CopyModal } from './CopyModal';
import { CreateFolderModal } from './CreateFolderModal';
import { FileBrowser } from './FileBrowser';
import { GiftSpotlight } from './GiftSpotlight';
import { LeaveShareModal } from './LeaveShareModal';
import type { Notifications } from './Notifications';
import { RenameModal } from './RenameModal';
import { DropdownButtonsNames, ShareModal, ShareWithAnyoneDropdownButtonsNames } from './ShareModal';
import { ShareModalSettings } from './ShareModalSettings';
import { Sidebar } from './Sidebar';
import { Toolbar, ToolbarButtons } from './Toolbar';
import { TransferManager } from './TransferManager';
import {
    type EmptyPageTextInfo,
    NotificationsText,
    Section,
    ShareModalText,
    type UsingComponent,
    WAIT_FOR_SHARE_LOAD,
    getItemSharedNotificationText,
    getNotificationName,
} from './constants';
import type { ChosenFile, PageDriver, PageLocator } from './driver';

/**
 * For a given component perform the actions added as objects
 * @param component Toolbar | Context | Sidebar
 * @param actions
 */
export const performActionUsingComponent = async (
    component: UsingComponent,
    actions: {
        toolbar?: () => Promise<void>;
        context?: () => Promise<void>;
        CTA?: () => Promise<void>;
    }
) => {
    switch (component) {
        case Section.toolbar:
            if (actions.toolbar) {
                await actions.toolbar();
            }
            break;
        case Section.context:
            if (actions.context) {
                await actions.context();
            }
            break;
        case Section.CTA:
            if (actions.CTA) {
                await actions.CTA();
            }
            break;
        default:
            if (actions.toolbar) {
                await actions.toolbar();
            }
            break;
    }
};

/** A file to upload. */
export type UploadFile = { name: string; content: string };
/** A folder to upload, with its files and subfolders. */
export type UploadFolder = { name: string; files: UploadFile[]; folders?: UploadFolder[] };

const transferOf = ({ name, content }: UploadFile) => ({ name, size: content.length });

// The files of `folder` and its subfolders, each with its path from the chosen folder.
const folderFiles = (folder: UploadFolder, path: string): ChosenFile[] => [
    ...folder.files.map((file) => ({ ...file, path: `${path}/${file.name}` })),
    ...(folder.folders ?? []).flatMap((sub) => folderFiles(sub, `${path}/${sub.name}`)),
];

export class BasePage {
    protected readonly driver: PageDriver;

    readonly fileBrowser: FileBrowser;
    readonly toolbar: Toolbar;
    readonly contextMenu: ContextMenu;
    readonly sidebar: Sidebar;
    readonly transferManager: TransferManager;
    readonly renameModal: RenameModal;
    readonly spotlightClose: PageLocator;
    readonly createFolderModal: CreateFolderModal;
    readonly shareModal: ShareModal;
    readonly leaveShareModal: LeaveShareModal;
    readonly shareModalSettings: ShareModalSettings;
    readonly giftSpotlight: GiftSpotlight;
    readonly notifications: Notifications;
    private readonly copyModal: CopyModal;

    readonly onboardingDismissButton: PageLocator;
    readonly onboardingV2: PageLocator;

    protected emptyListPlaceholder: PageLocator;

    protected overlayModal: PageLocator;

    protected unsupportedPageLocator: PageLocator;

    constructor(driver: PageDriver, notifications: Notifications) {
        this.driver = driver;

        this.fileBrowser = new FileBrowser(driver);
        this.toolbar = new Toolbar(driver);
        this.contextMenu = new ContextMenu(driver);
        this.sidebar = new Sidebar(driver);
        this.renameModal = new RenameModal(driver);

        this.transferManager = new TransferManager(driver);
        this.createFolderModal = new CreateFolderModal(driver);
        this.shareModal = new ShareModal(driver);
        this.leaveShareModal = new LeaveShareModal(driver);
        this.shareModalSettings = new ShareModalSettings(driver);
        this.giftSpotlight = new GiftSpotlight(driver);
        this.notifications = notifications;
        this.copyModal = new CopyModal(driver);

        this.spotlightClose = driver.actions.css(driver.root, '.spotlight-close');

        this.onboardingDismissButton = driver.root.getByTestId('drive-onboarding-dismiss');
        this.onboardingV2 = driver.root.getByTestId('drive-onboarding-v2');

        this.emptyListPlaceholder = driver.actions.css(driver.root, 'main figure');

        this.overlayModal = driver.actions.css(driver.root, '.modal-two-content');

        this.unsupportedPageLocator = driver.root.getByText('You are using an unsupported browser');
    }

    async verifyEmptyList({ headerText, infoText, buttonText }: EmptyPageTextInfo, locator?: PageLocator) {
        const placeholder = locator ?? this.emptyListPlaceholder;
        const { actions, expect } = this.driver;

        if (headerText) {
            const headerElementText = actions.or(actions.css(placeholder, 'h3'), actions.css(placeholder, 'h1'));
            await expect.text(headerElementText, headerText, {
                message: `Header element should be present and have text: "${headerText}"`,
            });
        }

        if (infoText) {
            // an empty view can hold several paragraphs, so match the whole list of them
            const infoTexts = Array.isArray(infoText) ? infoText : [infoText];
            const infoElementsText = actions.css(placeholder, 'p');
            const message = `Info elements should be present and have text: "${infoText}"`;
            await expect.count(infoElementsText, infoTexts.length, { message });
            for (const [index, text] of infoTexts.entries()) {
                await expect.text(infoElementsText.nth(index), text, { message });
            }
        }

        if (buttonText) {
            const buttonElementText = actions.css(placeholder, 'button');
            await expect.text(buttonElementText, buttonText, {
                message: `Button should be present and have text: "${buttonText}"`,
            });
        }

        // illustrations are an `img` on the older empty views and an inlined `svg` on the newer ones
        const imageElement = actions.css(placeholder, 'img, svg').first();
        await expect.visible(imageElement, { message: `Image should be present` });
    }

    async waitForEmptyPageDetached(timeout?: number) {
        await this.driver.expect.hidden(this.emptyListPlaceholder, {
            message: 'Empty list placeholder should be hidden',
            timeout,
        });
    }

    async waitForEmptyList(timeout: number) {
        await this.driver.expect.visible(this.emptyListPlaceholder, {
            message: 'Empty list placeholder should be visible',
            timeout,
        });
    }

    // to avoid flakiness, close the spotlight so that it won't interfere with other clicks
    async dismissSpotlight({ closeSpotlight }: { closeSpotlight: boolean } = { closeSpotlight: true }) {
        if (closeSpotlight) {
            if (await this.driver.actions.isVisible(this.giftSpotlight.spotlightInnerCloseButton)) {
                await this.giftSpotlight.closeSpotlight();
            }
        }
    }

    async verifyUnsupportedBrowser({ visible = true }: { visible: boolean }) {
        const message = 'Unsupported browser page locator should be visible';
        if (visible) {
            await this.driver.expect.visible(this.unsupportedPageLocator, { message });
        } else {
            await this.driver.expect.hidden(this.unsupportedPageLocator, { message });
        }
    }

    async openShareModal(itemName: string) {
        await this.fileBrowser.selectItems(itemName);
        await this.toolbar.click(ToolbarButtons.shareLink);
        await this.shareModal.waitForOpened();
    }

    async deselectItem(itemName: string) {
        await this.fileBrowser.deselectItems(itemName);
    }

    async createInvitations(emails: string[], ...itemsNames: string[]) {
        for (const item of itemsNames) {
            await this.openShareModal(item);

            await this.shareModal.shareWithAddresses(emails, {
                permission: DropdownButtonsNames.editPermission,
                itemName: item,
            });

            await this.notifications.verifyText(getItemSharedNotificationText(item));

            for (const email of emails) {
                await this.shareModal.verifyMemberState(email, DropdownButtonsNames.editPermission);
            }

            await this.shareModal.close();

            await this.fileBrowser.deselectItems(item);
        }
    }

    /**
     * Verify that toolbar displays the specified buttons, their count, and no other button
     * @param buttonsToCheck an array of Toolbar buttons to be checked
     * @param enabledState whether it's enabled or disabled
     */
    async verifyToolbarState(
        buttonsToCheck: ToolbarButtons[],
        options: {
            enabledState?: boolean;
            visibleState?: boolean;
        } = { enabledState: true, visibleState: true }
    ) {
        await this.toolbar.verifyActionCount(buttonsToCheck.length);
        await this.toolbar.verifyButtonsState({
            buttons: buttonsToCheck,
            enabled: options.enabledState ?? true,
            visible: options.visibleState ?? true,
        });
    }

    /** Clicks "New document" or "New spreadsheet" in `usingComponent`: the app opens Docs or Sheets in a new tab. */
    async startCreateDocument(docType: 'sheet' | 'document', usingComponent: UsingComponent = Section.toolbar) {
        const actions = {
            sheet: {
                toolbar: () => this.toolbar.click(ToolbarButtons.newSheet),
                context: async () => {
                    await this.fileBrowser.clickEmptySpace();
                    await this.contextMenu.click(ContextMenuButtons.sheet);
                },
                CTA: async () => {
                    await this.sidebar.clickMainButton();
                    await this.sidebar.createSheetButton.click();
                },
            },
            document: {
                toolbar: () => this.toolbar.click(ToolbarButtons.createNewDocument),
                context: async () => {
                    await this.fileBrowser.clickEmptySpace();
                    await this.contextMenu.click(ContextMenuButtons.newDocument);
                },
                CTA: async () => {
                    await this.sidebar.clickMainButton();
                    await this.sidebar.createDocumentButton.click();
                },
            },
        };

        await performActionUsingComponent(usingComponent, actions[docType]);
    }

    async createFolder(folderName: string, usingComponent: UsingComponent = Section.toolbar) {
        await performActionUsingComponent(usingComponent, {
            toolbar: async () => {
                await this.toolbar.click(ToolbarButtons.createNewFolder);
            },
            CTA: async () => {
                await this.sidebar.clickMainButton();
                await this.sidebar.createNewFolderButton.click();
            },
        });

        await this.createFolderModal.createFolder(folderName);
        await this.fileBrowser.verifyItemsExist(folderName);
    }

    async shareLink(itemName: string, usingComponent: UsingComponent = Section.toolbar) {
        await this.fileBrowser.selectItems(itemName);

        await performActionUsingComponent(usingComponent, {
            toolbar: async () => {
                await this.toolbar.openShareModal();
            },
            context: async () => {
                await this.contextMenu.openShareModal();
            },
        });

        await this.shareModal.toggleShareWithAnyone();
        await this.shareModal.waitForOpened();
        await this.shareModal.verifyHeaderText(`${ShareModalText.header} "${itemName}"`);
    }

    async rename({
        itemName,
        newName,
        submit = true,
        usingComponent = Section.toolbar,
    }: {
        itemName: string;
        newName: string;
        submit?: boolean;
        usingComponent?: UsingComponent;
    }) {
        await performActionUsingComponent(usingComponent, {
            toolbar: async () => {
                await this.fileBrowser.selectItems(itemName);
                await this.toolbar.click(ToolbarButtons.rename);
            },
            context: async () => {
                await this.fileBrowser.openContextMenu(itemName);
                await this.contextMenu.click(ContextMenuButtons.rename);
            },
        });

        await this.renameModal.waitForOpened();
        await this.renameModal.fillName(newName);
        if (submit) {
            await this.renameModal.submit();
            await this.fileBrowser.waitToFinishLoading();
        }
    }

    async verifyRenamedSuccess(oldName: string, newName: string) {
        if (oldName === newName) {
            await this.fileBrowser.verifyItemsExist(newName);
            return;
        }
        await this.fileBrowser.verifyItemsNotExist(oldName);
        await this.fileBrowser.verifyItemsExist(newName);
    }

    async getPublicLink(
        itemName: string,
        { permission, getPassword }: { permission?: ShareWithAnyoneDropdownButtonsNames; getPassword?: boolean } = {
            permission: ShareWithAnyoneDropdownButtonsNames.viewPermission,
            getPassword: false,
        }
    ) {
        await this.fileBrowser.selectItems(itemName);
        await this.toolbar.openShareModal();
        await this.fileBrowser.waitToFinishLoading(WAIT_FOR_SHARE_LOAD);
        await this.shareModal.toggleShareWithAnyone();
        if (permission) {
            await this.shareModal.setShareWithAnyonePermission({
                permission: permission || ShareWithAnyoneDropdownButtonsNames.viewPermission,
            });
        }
        const link = await this.shareModal.getLink();

        let password: string = 'HardCoded!';
        if (getPassword) {
            await this.shareModal.openPublicLinkSettings();
            password = (await this.shareModalSettings.getPassword()) || 'HardCoded!';
            await this.shareModalSettings.close();
        }

        await this.shareModal.close();
        await this.shareModal.waitForClosed();
        await this.fileBrowser.deselectItems(itemName);
        return { link, password };
    }

    async shareItemWithPassword(itemName: string, password: string) {
        await this.fileBrowser.selectItems(itemName);
        await this.toolbar.openShareModal();

        await this.shareModal.toggleShareWithAnyone({ enabled: true });

        await this.shareModal.openPublicLinkSettings();

        await this.shareModalSettings.setPassword(password);
        await this.shareModal.submit();
        await this.notifications.verifySuccessText(NotificationsText.savedSettingsShare);
        await this.notifications.waitForNoNotification();

        const link = await this.shareModal.getLink();

        await this.shareModal.close();
        await this.shareModal.waitForClosed();

        return { link, password };
    }

    async copyNode({
        nodeName,
        parentFolder,
        destinationFolder,
    }: {
        nodeName: string;
        parentFolder?: string | string[];
        destinationFolder: string;
    }) {
        const expectedText = `"${getNotificationName(nodeName)}" copiedUndo`;

        await this.fileBrowser.selectItems(nodeName);

        await this.toolbar.click(ToolbarButtons.copy);

        await this.copyModal.copyToFolder({ parentFolder, destinationFolder });
        await this.notifications.verifySuccessText(expectedText);
    }

    /** Clicks "Upload file" or "Upload folder" in `usingComponent` (not drag and drop): it opens the file chooser. */
    async openUploadChooser(isFolder: boolean, usingComponent: UsingComponent = Section.toolbar) {
        await performActionUsingComponent(usingComponent, {
            toolbar: () => this.toolbar.click(isFolder ? ToolbarButtons.uploadFolder : ToolbarButtons.uploadFile),
            context: async () => {
                await this.fileBrowser.clickEmptySpace();
                await this.contextMenu.click(
                    isFolder ? ContextMenuButtons.uploadFolder : ContextMenuButtons.uploadFile
                );
            },
            CTA: async () => {
                await this.sidebar.clickMainButton();
                await (isFolder ? this.sidebar.uploadFolderButton : this.sidebar.uploadFileButton).click();
            },
        });
    }

    /**
     * Uploads files, or folders, into the current folder, as the e2e `upload` does with files from disk: through the file
     * chooser of `usingComponent`, or dropped on the file list. Then waits for the transfers to finish, unless
     * `waitForTransferCompletion` is false.
     */
    async uploadItems(
        items: UploadFile[] | UploadFolder[],
        {
            usingComponent = Section.toolbar,
            waitForTransferCompletion = true,
        }: { usingComponent?: UsingComponent; waitForTransferCompletion?: boolean } = {}
    ) {
        const folders = (items as (UploadFile | UploadFolder)[]).filter(
            (item): item is UploadFolder => 'files' in item
        );
        const isFolder = folders.length > 0;
        const files = isFolder
            ? folders.flatMap((folder) => folderFiles(folder, folder.name))
            : (items as UploadFile[]);

        if (usingComponent === Section.dragAndDrop) {
            await this.dropUploadItems(files);
        } else {
            await this.driver.actions.chooseFiles(() => this.openUploadChooser(isFolder, usingComponent), files);
        }

        await this.transferManager.verifyTransferManagerVisible(true);

        if (waitForTransferCompletion) {
            // As the e2e test: a folder is created by the app (size 0), then its own files, not those of its subfolders.
            const transfers = isFolder
                ? folders.flatMap((folder) => [{ name: folder.name, size: 0 }, ...folder.files.map(transferOf)])
                : files.map(transferOf);
            await this.transferManager.waitUntilAllTransfersCompleted(...transfers);
            await this.fileBrowser.waitToFinishLoading();
            await this.transferManager.verifyTransfersExist({ expectedFileNames: items.map(({ name }) => name) });
        }
    }

    // As the e2e drag and drop: drag events to show the drop overlay, then a drop on it. Folders are dropped as files
    // with their `webkitRelativePath`, the rest as Playwright's `Locator.drop()` does.
    private async dropUploadItems(files: ChosenFile[]) {
        const { root, actions, expect } = this.driver;
        const zone = root.getByTestId('drag-and-drop-upload');
        // As Playwright's `dispatchEvent`, which waits for the element.
        await expect.visible(zone, { message: 'The drop zone should be visible' });
        await actions.evaluateAll(
            zone,
            (elements) => {
                const dataTransfer = new DataTransfer();
                dataTransfer.items.add(new File([''], 'placeholder', { type: 'text/plain' }));
                for (const type of ['dragenter', 'dragover']) {
                    elements[0]?.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer }));
                }
            },
            null
        );

        const overlay = actions.css(zone, '.upload-drag-drop');
        await expect.visible(overlay, { message: 'The drop overlay should be visible' });
        await actions.evaluateAll(
            overlay,
            (elements, arg) => {
                const element = elements[0];
                const chosen = JSON.parse((arg as { files: string }).files) as {
                    name: string;
                    content: string;
                    path?: string;
                }[];
                const dropped = chosen.map(({ name, content, path }) => {
                    const file = new File([content], name);
                    if (path) {
                        Object.defineProperty(file, 'webkitRelativePath', { value: path });
                    }
                    return file;
                });
                if (chosen.some(({ path }) => path)) {
                    const items = dropped.map((file) => ({
                        kind: 'file',
                        type: file.type,
                        getAsFile: () => file,
                        webkitGetAsEntry: () => null,
                    }));
                    const drop = new Event('drop', { bubbles: true, cancelable: true });
                    Object.defineProperty(drop, 'dataTransfer', { value: { types: ['Files'], files: dropped, items } });
                    element.dispatchEvent(drop);
                    return;
                }
                const dataTransfer = new DataTransfer();
                dropped.forEach((file) => dataTransfer.items.add(file));
                const dispatch = (type: string) =>
                    element.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer }));
                dispatch('dragenter');
                // As Playwright: a target that does not accept the drag over it rejects the drop.
                if (dispatch('dragover')) {
                    dispatch('dragleave');
                    throw new Error('The drop target rejected the drop');
                }
                dispatch('drop');
            },
            { files: JSON.stringify(files) }
        );
    }
}
