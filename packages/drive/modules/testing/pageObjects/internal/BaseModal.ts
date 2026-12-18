import { WAIT_FOR_EVENT_LOOP } from './constants';
import type { PageDriver, PageLocator } from './driver';
import { resetScroll, scrollIntoViewHelper } from './scroll';

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export class BaseModal {
    protected readonly driver: PageDriver;

    readonly volumeLockedBanner: PageLocator;
    readonly loader: PageLocator;
    readonly modal: PageLocator;
    readonly modalContent: PageLocator;
    readonly confirmButton: PageLocator;
    readonly closeIcon: PageLocator;
    readonly modalOverlayClosed: PageLocator;
    readonly toggleLoader: PageLocator;

    protected readonly directoryTree: PageLocator;
    protected readonly directoryScrollContainer: PageLocator;

    /** `submit`: the name of the button that confirms the modal, its submit button by default. */
    constructor(driver: PageDriver, { submit }: { submit?: string | RegExp } = {}) {
        this.driver = driver;
        const { root, actions } = driver;

        this.volumeLockedBanner = root.getByTestId('recovery-banner:main');
        this.loader = actions.css(root, '.ellipsis-loader');
        this.modal = root.getByRole('dialog').last();
        this.modalContent = actions.css(this.modal, '.modal-two-content');
        this.confirmButton = submit
            ? this.modal.getByRole('button', { name: submit })
            : actions.css(this.modal, 'button[type="submit"]');
        this.closeIcon = this.modal.getByTestId('modal:close');
        this.modalOverlayClosed = actions.css(root, '.modal-two-backdrop.hidden');
        this.toggleLoader = actions.css(root, '.toggle-container--loading');

        this.directoryTree = this.modal.getByTestId('directorytree-root');
        this.directoryScrollContainer = actions.css(this.modal, '.folder-tree');
    }

    /** Waits until every loader in `locator` (the modal by default) is hidden, one after the other. */
    async waitToFinishLoading({
        locator,
        timeout = WAIT_FOR_EVENT_LOOP,
        message,
    }: { locator?: PageLocator; timeout?: number; message?: string } = {}) {
        const circleLoader = (locator ?? this.modal).getByTestId('circle-loader');
        const loaders = await this.driver.actions.count(circleLoader);
        for (let i = 0; i < loaders; i++) {
            await this.driver.expect.hidden(circleLoader.nth(i), {
                message: message ?? `Loading states should be hidden within ${timeout}ms`,
                timeout,
            });
        }
    }

    async submit() {
        await this.confirmButton.click();
    }

    /** Defaults to `enabled`. */
    async verifySubmitButtonState({ enabled }: { enabled: boolean } = { enabled: true }) {
        await this.driver.expect.enabled(this.confirmButton, enabled, {
            message: `Submit button should be ${enabled ? 'enabled' : 'disabled'}`,
            timeout: 500,
        });
    }

    async verifyTooltip(text: string) {
        await this.driver.actions.mouseOver(this.confirmButton);
        const tooltip = this.driver.root.getByRole('tooltip');
        await this.driver.expect.visible(tooltip, {
            message: 'The tooltip should be visible after hovering over move for couple of seconds',
        });
        await this.driver.expect.text(tooltip, text, { message: 'Tooltip should have correct text' });
    }

    async close() {
        await this.closeIcon.click();
    }

    async waitForOpened(timeout?: number) {
        await this.waitToFinishLoading();
        await this.driver.expect.visible(this.modal, { message: 'Modal should be opened', timeout });
    }

    async waitForClosed() {
        await this.driver.expect.hidden(this.modal, { message: 'Modal should be closed' });
        await this.driver.expect.hidden(this.modalOverlayClosed, { message: 'Modal should be closed' });
    }

    async confirm() {
        await this.submit();
        await this.waitForClosed();
    }

    getItemName(folderName: string) {
        return this.modal.getByText(folderName, { exact: true });
    }

    async verifyHeaderText(expectedText: string) {
        await this.driver.expect.visible(this.modal.getByText(expectedText).first(), {
            message: `Modal should show "${expectedText}"`,
        });
    }

    async verifyDescriptionText(expectedText: string) {
        await this.driver.expect.text(this.modalContent, expectedText, {
            message: `Modal content should have ${expectedText}`,
        });
    }

    async verifyBannerText(bannerText: string) {
        await this.driver.expect.text(this.volumeLockedBanner, new RegExp(escape(bannerText)), {
            message: `Banner text should have ${bannerText}`,
        });
    }

    async checkToggle(toggle: PageLocator, { enabled }: { enabled: boolean } = { enabled: true }) {
        await this.driver.expect.hidden(this.toggleLoader, {
            message: 'Toggle loader should be hidden',
            timeout: 5000,
        });

        const classes = await this.driver.actions.getAttribute(this.driver.actions.css(toggle, 'div').first(), 'class');
        const checked = classes?.includes('toggle-container--checked') ?? false;
        if (checked !== enabled) {
            await toggle.click();
        }

        await this.driver.expect.hidden(this.toggleLoader, {
            message: 'Toggle loader should be hidden after action',
            timeout: 10_000,
        });
        await this.verifyToggleEnabled(toggle, { enabled });
    }

    async verifyToggleEnabled(toggle: PageLocator, { enabled }: { enabled: boolean } = { enabled: true }) {
        // Disabling it from the main share modal closes the modal.
        if (await this.driver.actions.isVisible(toggle)) {
            // Only the checked class: the toggle has others, as `toggle-container--ngc` with the NGC uplift, so
            // "toggle-container toggle-container--checked toggle-container--ngc" is enabled. Not the checkbox, whose
            // state can lag behind the toggle's while an action runs.
            const container = this.driver.actions.css(toggle, 'div').first();
            const checkedClass = /\btoggle-container--checked\b/;
            const options = { message: `Toggle should be ${enabled ? 'enabled' : 'disabled'}`, timeout: 1000 };
            await (enabled
                ? this.driver.expect.attribute(container, 'class', checkedClass, options)
                : this.driver.expect.notAttribute(container, 'class', checkedClass, options));
            // Settled, as the whole class compared before: a toggle still loading is neither, and not every caller
            // waits for the loader first (`verifyExpirationToggle`)
            await this.driver.expect.notAttribute(container, 'class', /\btoggle-container--loading\b/, options);
        }
    }

    protected getDirectoryTreeItem(itemName: string) {
        // An item holds its subfolders: its own name is the first one in it. `has` is relative to the item.
        return this.driver.actions.has(
            this.directoryTree.getByTestId('directorytree-item'),
            this.driver.root.getByTestId('directorytree-item-name').first().getByText(itemName, { exact: true })
        );
    }

    protected async verifyDirectoryTreeItemSelected(itemName: string) {
        await this.driver.expect.attribute(
            this.driver.actions.css(this.getDirectoryTreeItem(itemName), 'input').first(),
            'data-testid',
            'directorytree-item-selected',
            { message: `"${itemName}" should be selected` }
        );
    }

    /**
     * Expands the folders of `path` in the directory tree, then selects the last one. `path` starts at `My files` or
     * `Computers`, or under `root` otherwise (`My files` by default, or a device name).
     */
    protected async selectInDirectoryTree(path: string[], { root = 'My files' }: { root?: string } = {}) {
        await this.waitForOpened();
        await resetScroll(this.driver, this.directoryScrollContainer);

        const knownRoots = ['My files', 'Computers'];
        const fullPath = knownRoots.includes(path[0]) ? path : [root, ...path];

        for (const [index, itemName] of fullPath.entries()) {
            const item = this.getDirectoryTreeItem(itemName);
            await scrollIntoViewHelper(this.driver, item, this.directoryScrollContainer);

            if (index === fullPath.length - 1) {
                await this.driver.actions.css(item, '.directory-tree-node').first().click();
                await this.verifyDirectoryTreeItemSelected(itemName);
            } else {
                const expandButton = item.getByRole('button').first();
                if ((await this.driver.actions.getAttribute(expandButton, 'aria-expanded')) === 'false') {
                    await expandButton.click();
                    await this.driver.expect.attribute(expandButton, 'aria-expanded', 'true', {
                        message: 'Folder should be expanded',
                    });
                }
                await this.waitToFinishLoading();
            }
        }
    }
}
