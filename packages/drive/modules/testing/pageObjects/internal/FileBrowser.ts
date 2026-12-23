import { SORT_DIRECTION } from '@proton/shared/lib/constants';

import { FileBrowserLayout, WAIT_FOR_EVENT_LOOP } from './constants';
import type { PageDriver, PageLocator } from './driver';
import { callForEachScrollablePage, scrollIntoViewHelper } from './scroll';

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export class FileBrowser {
    protected readonly driver: PageDriver;

    private readonly getHeaderElement: (text: string) => PageLocator = (text: string) =>
        this.driver.root.getByTestId('sort-by').getByText(text);

    private readonly getItemRowLocator: (itemName: string) => PageLocator = (itemName: string) => {
        const { root, actions } = this.driver;
        const nameCells = actions.or(root.getByTestId('name-cell'), root.getByTestId('column-name'));
        return actions.has(
            root.getByRole('row'),
            actions.or(
                // File and folder names are the cell's text: `MiddleEllipsis` has no `aria-label`.
                nameCells.getByText(itemName, { exact: true }),
                // Device names are an `aria-label`, next to the device icon.
                actions.getByLabel(nameCells, itemName, { exact: true })
            )
        );
    };

    // for duplicate device names
    private readonly getSameNameItemRowLocator: (itemName: string, nth: number) => PageLocator = (
        itemName: string,
        nth: number
    ) => this.getItemRowLocator(itemName).nth(nth);

    private readonly getGridItemLocator: (itemName: string) => PageLocator = (itemName: string) =>
        this.driver.actions.getByLabel(this.allGridItems, itemName);

    private readonly getItemCheckbox: (itemName: string) => Promise<PageLocator> = async (itemName: string) =>
        (await this.getItem(itemName)).getByRole('checkbox');

    private readonly getItemMoreButton: (itemName: string) => Promise<PageLocator> = async (itemName: string) =>
        (await this.getItem(itemName)).getByTestId('column-options').getByRole('button');

    private readonly getItemTrashLocation: (itemName: string) => PageLocator = (itemName: string) =>
        this.driver.root.getByRole('row', { name: itemName }).getByTestId('column-location');

    private readonly getSortHeader: (itemName: string) => PageLocator = (itemName: string) =>
        this.driver.actions.css(this.driver.root.getByRole('columnheader', { name: itemName }), 'div');

    private readonly getItemManageShareButton: (itemName: string) => Promise<PageLocator> = async (itemName: string) =>
        (await this.getItem(itemName)).getByRole('button', { name: 'Manage share' });

    private readonly getThumbnailElementByItemName: (itemName: string) => PageLocator = (itemName: string) =>
        this.driver.actions.css(
            this.driver.root.getByTestId('column-name').filter({ hasText: itemName }),
            '//img[@src]'
        );

    private readonly getSortByGrid: (sortBy: string) => PageLocator = (sortBy: string) =>
        this.driver.actions.css(this.driver.root, '.dropdown-content').getByRole('button', { name: sortBy });

    protected readonly getAppByTitle: (appName: string) => PageLocator = (appName: string) =>
        this.driver.actions.getByTitle(this.appSwitcherContent, `Proton ${appName}`);

    private readonly appSwitcher: ({ expanded }: { expanded: boolean }) => PageLocator = ({
        expanded,
    }: {
        expanded: boolean;
    }) => this.driver.root.getByRole('button', { name: 'Proton applications', expanded });

    readonly sidebarSection: PageLocator;
    readonly circleLoader: PageLocator;
    readonly breadcrumbs: PageLocator;
    readonly breadcrumbsStacked: PageLocator;
    readonly emptyDirectoryHeader: PageLocator;
    readonly sortDropDown: PageLocator;
    readonly allGridItems: PageLocator;
    readonly allGridItemsNames: PageLocator;
    readonly allItems: PageLocator;
    readonly allPendingInvites: PageLocator;
    readonly selectAllCheckbox: PageLocator;
    readonly selectAllCheckboxText: PageLocator;
    readonly scrollContainer: PageLocator;
    readonly tableBody: PageLocator;
    readonly appSwitcherContent: PageLocator;
    readonly crashPage: PageLocator;

    constructor(driver: PageDriver) {
        this.driver = driver;
        const { root, actions } = driver;

        this.sidebarSection = actions.css(root, '.sidebar');
        this.circleLoader = root.getByTestId('circle-loader');
        this.breadcrumbs = root.getByTestId('collapsing-breadcrumbs');
        this.breadcrumbsStacked = root.getByTestId('dropdown-button').getByRole('button');
        this.emptyDirectoryHeader = root.getByRole('figure').getByRole('heading');
        this.sortDropDown = root.getByTestId('toolbar-sort');
        this.allGridItems = root.getByTestId('grid-item');
        this.allGridItemsNames = root.getByTestId('grid-item-name');
        this.allItems = root.getByTestId('name-cell');
        this.allPendingInvites = actions
            .has(root.getByRole('row'), root.getByTestId('share-accept-button'))
            .getByTestId('name-cell');
        this.selectAllCheckbox = root.getByTestId('checkbox-select-all');
        this.selectAllCheckboxText = actions.css(this.selectAllCheckbox, '..');
        this.scrollContainer = root.getByTestId('drive-explorer-scroll');
        this.tableBody = actions.css(this.scrollContainer, 'tbody');
        this.appSwitcherContent = root.getByTestId('apps-dropdown-item');
        this.crashPage = root.getByText('please refresh');
    }

    /** Waits until every loader on the page is hidden. */
    async waitToFinishLoading(timeout?: number) {
        const loaders = await this.driver.actions.count(this.circleLoader);
        for (let i = 0; i < loaders; i++) {
            await this.driver.expect.hidden(this.circleLoader.nth(i), {
                message: `Loading states should be hidden within ${timeout ?? WAIT_FOR_EVENT_LOOP}ms`,
                timeout: timeout ?? WAIT_FOR_EVENT_LOOP,
            });
        }
    }

    async waitForRecoverFolder(folderName: string, timeout: number) {
        await this.driver.expect.visible(
            this.driver.actions.has(
                this.driver.root.getByRole('row'),
                this.driver.root.getByText(folderName, { exact: true })
            ),
            { message: 'Recovered folder should be present', timeout }
        );
    }

    /**
     * Returns the item locator specified by the item name depending on the
     * current selected `layout`
     *
     * **Usage:**
     *
     * ```ts
     * const item = await getItem('folder1');
     * await item.click();
     * ```
     *
     * @param layout as `FileBrowserLayout`
     */
    async getItem(
        itemName: string,
        {
            layout,
        }: {
            /**
             * Defaults to `List` layout, can be `Grid` layout as well.
             */
            layout: FileBrowserLayout;
        } = { layout: FileBrowserLayout.List }
    ) {
        let item;
        switch (layout) {
            case FileBrowserLayout.List:
                item = this.getItemRowLocator(itemName);
                break;
            case FileBrowserLayout.Grid:
                item = this.getGridItemLocator(itemName);
        }

        await scrollIntoViewHelper(this.driver, item, this.scrollContainer);

        return item;
    }

    getBreadcrumbTexts() {
        return this.driver.actions.allTextContents(this.breadcrumbs.getByRole('listitem'));
    }

    async verifyBreadcrumbTexts(...expectedText: string[]) {
        await this.verifyTexts(
            this.breadcrumbs.getByRole('listitem'),
            expectedText,
            `Breadcrumbs should have correct text`
        );
    }

    async verifyStackedBreadcrumbText(...expectedText: string[]) {
        await this.verifyTexts(this.breadcrumbsStacked, expectedText, 'Stacked breadcrumbs should have correct text');
    }

    /** As Playwright's `toHaveText(array)`: as many elements as `expectedText`, each with its text, in order. */
    private async verifyTexts(locator: PageLocator, expectedText: string[], message: string) {
        await this.driver.expect.count(locator, expectedText.length, { message });
        for (const [index, text] of expectedText.entries()) {
            await this.driver.expect.text(locator.nth(index), text, { message });
        }
    }

    getNumberOfItems() {
        return this.driver.actions.count(this.allItems);
    }

    getAllItemsName() {
        return this.driver.actions.allTextContents(this.allItems);
    }

    /**
     * Names of every row of the list, scrolling through it: the list is windowed, so `getAllItemsName` only reads the
     * rows in the page. Rows are told apart by item, so a name held by several items (the trash) is listed each time.
     */
    async getAllListedItemsNames() {
        const names = new Map<string, string>();
        await callForEachScrollablePage(this.driver, this.scrollContainer, async () => {
            const rows = await this.driver.actions.evaluateAll(
                this.driver.root.getByTestId('drive-explorer-row'),
                (nodes) =>
                    nodes.map((node) => [
                        node.getAttribute('data-drive-explorer-item-uid') ?? '',
                        node.querySelector('[data-testid="name-cell"]')?.textContent ?? '',
                    ]),
                undefined
            );
            for (const [uid, name] of rows) {
                names.set(uid, name);
            }
        });
        return [...names.values()];
    }

    getPendingInvitesName() {
        return this.driver.actions.allTextContents(this.allPendingInvites);
    }

    getBreadcrumbStackedTexts() {
        return this.driver.actions.allTextContents(this.breadcrumbsStacked);
    }

    async clickBreadcrumb(breadcrumb: string) {
        await this.breadcrumbs.getByRole('listitem').filter({ hasText: breadcrumb }).click();
    }

    async doubleClick(
        itemName: string,
        { layout }: { layout: FileBrowserLayout } = { layout: FileBrowserLayout.List }
    ) {
        const itemLocator = await this.getItem(itemName, { layout });
        await this.driver.actions.doubleClick(itemLocator);
    }

    async openItem(
        itemName: string,
        { layout, isBookmark }: { layout?: FileBrowserLayout; isBookmark?: boolean } = {
            layout: FileBrowserLayout.List,
            isBookmark: false,
        }
    ) {
        await this.doubleClick(itemName, { layout: layout ?? FileBrowserLayout.List });
        if (!isBookmark) {
            await this.waitToFinishLoading();
        }
    }

    async openSubfolder(...folderNames: string[]) {
        for (const folder of folderNames) {
            await this.openItem(folder);
        }
    }

    async openContextMenu(itemName: string) {
        const itemRow = await this.getItem(itemName);
        await this.driver.actions.rightClick(itemRow);
    }

    /**
     * Right-clicks the centre of the file list, or of the empty folder placeholder, which opens their context menu when
     * no item is there. The e2e class clicks below the last row instead.
     */
    async clickEmptySpace() {
        const { root, actions } = this.driver;
        await actions.rightClick(
            actions.or(root.getByTestId('drive-explorer'), root.getByTestId('my-files-empty-placeholder'))
        );
    }

    async openShareModalFromIcon(itemName: string) {
        const shareIcon = await this.getItemManageShareButton(itemName);
        await shareIcon.click();
    }

    async selectItems(...itemNames: string[]) {
        const [firstItem] = itemNames;
        if (firstItem !== undefined) {
            const firstItemCheckbox = await this.getItemCheckbox(firstItem);

            // fallback to hover than set checked
            try {
                await this.driver.actions.setChecked(firstItemCheckbox, true, { force: true });
            } catch {
                // setChecked started failing, after investigation it appears that it's doing so
                // due to the fact that checkboxes start appearing after one item is checked
                // so we hover the first item and then set it to checked to avoid this issue
                await firstItemCheckbox.hover();
                await this.driver.actions.setChecked(firstItemCheckbox, true);
            }
        }

        for (const item of itemNames) {
            const itemCheckbox = await this.getItemCheckbox(item);
            await this.driver.actions.setChecked(itemCheckbox, true);

            await this.verifyItemsSelected(item, { checked: true });
        }
    }

    async deselectItems(...itemNames: string[]) {
        for (const item of itemNames) {
            const itemCheckbox = await this.getItemCheckbox(item);
            await this.driver.actions.setChecked(itemCheckbox, false);

            await this.verifyItemsSelected(item, { checked: false });
        }
    }

    async verifyItemsSelected(itemName: string, { checked }: { checked: boolean }) {
        const checkbox = await this.getItemCheckbox(itemName);
        await this.driver.expect.checked(checkbox, checked, { message: `Item ${itemName} should be selected` });
    }

    async selectDevice(deviceName: string) {
        const locator = await this.getItem(deviceName);
        await locator.click();
    }

    async selectSameNameDevice(deviceName: string, nth: number) {
        await this.getSameNameItemRowLocator(deviceName, nth).click();
    }

    async openSameNameDevice(deviceName: string, nth: number) {
        await this.driver.actions.doubleClick(this.getSameNameItemRowLocator(deviceName, nth));
    }

    /** From the pressed state of the rows, for lists without checkboxes or highlight (Computers). */
    async verifyOnlyItemSelected(itemName: string) {
        const pressed = this.scrollContainer.getByRole('button', { pressed: true });
        await this.driver.expect.count(pressed, 1, { message: 'Should have one item selected' });
        await this.driver.expect.visible(
            this.driver.actions.has(
                this.getItemRowLocator(itemName),
                this.driver.root.getByRole('button', { pressed: true })
            ),
            { message: `Item ${itemName} should be selected` }
        );
    }

    async verifyNoItemSelected() {
        await this.driver.expect.count(this.scrollContainer.getByRole('button', { pressed: true }), 0, {
            message: 'Should have no item selected',
        });
    }

    async openMoreButton(itemName: string) {
        const itemRow = await this.getItemMoreButton(itemName);
        await itemRow.click();
        await this.driver.expect.visible(
            this.driver.actions.css(this.driver.root.getByRole('dialog'), '.dropdown-content'),
            { message: 'More button should open context menu', timeout: 1_000 }
        );
    }

    // from volume recovery
    async getRestoredFolderName() {
        // The name's text: `MiddleEllipsis` has no `aria-label`
        const restoredName = await this.driver.actions.textContent(
            this.driver.root.getByTestId('column-name').getByTestId('name-cell').first()
        );
        if (!restoredName) {
            throw new Error('Column name should not be null and should be available');
        }
        return restoredName;
    }

    async verifyRestoreFolderName() {
        const restoredName = await this.getRestoredFolderName();
        const now = new Date();
        const pad = (value: number) => String(value).padStart(2, '0');
        // `MM dd yyyy`
        const date = `${pad(now.getMonth() + 1)} ${pad(now.getDate())} ${now.getFullYear()}`;
        if (!new RegExp(`Restored files ${date}`).test(restoredName)) {
            throw new Error(`Restored folder name "${restoredName}" should match "Restored files ${date}"`);
        }
    }

    async verifyItemsExist(...itemNames: string[]) {
        for (const name of itemNames) {
            const itemRow = await this.getItem(name);
            await scrollIntoViewHelper(this.driver, itemRow, this.scrollContainer, async () => {
                await this.driver.expect.visible(itemRow, {
                    message: `Item "${name}" should be visible`,
                    timeout: WAIT_FOR_EVENT_LOOP,
                });
            });
        }
    }

    async verifyUploadedByColumn(uploadedBy: string, ...itemNames: string[]) {
        for (const name of itemNames) {
            const itemRow = await this.getItem(name);
            const uploadedByCell = this.driver.actions.css(itemRow.getByTestId('column-shared-by'), 'span').last();
            await this.driver.expect.text(uploadedByCell, uploadedBy, {
                message: `Item "${name}" should show uploaded by "${uploadedBy}"`,
            });
        }
    }

    async verifyExpiration({ expires, itemNames = [] }: { expires: string; itemNames?: string[] } = { expires: '' }) {
        for (const name of itemNames) {
            const itemRow = await this.getItem(name);
            await this.driver.expect.text(itemRow.getByTestId('column-share-expires'), new RegExp(escape(expires)), {
                message: `Item "${name}" should be shown as expired`,
            });
        }
    }

    async verifyLocation({ location, itemName }: { location: string; itemName: string }) {
        const itemRow = await this.getItem(itemName);
        await this.driver.expect.text(itemRow.getByTestId('column-location'), location, {
            message: `Shared item ${itemName} should have proper location: "${location}"`,
        });
    }

    async verifyItemsNotExist(...itemNames: string[]) {
        for (const name of itemNames) {
            const itemRow = await this.getItem(name);
            await callForEachScrollablePage(this.driver, this.scrollContainer, async () => {
                await this.driver.expect.hidden(itemRow, {
                    message: `Item "${name}" should not be present`,
                    timeout: WAIT_FOR_EVENT_LOOP,
                });
            });
        }
    }

    async verifyTrashLocation(recoveredFolderName?: string, ...files: { name: string; location: string }[]) {
        for (const { name, location } of files) {
            const fileLocation = await this.driver.actions.textContent(this.getItemTrashLocation(name));

            const expectedLocation =
                recoveredFolderName && location?.includes('My files') ? `${location}/${recoveredFolderName}` : location;
            if (fileLocation !== expectedLocation) {
                throw new Error(`File location should match: expected "${expectedLocation}", got "${fileLocation}"`);
            }
        }
    }

    async getSortDirection(name: string) {
        const header = this.getSortHeader(name);

        const arrowElement = this.driver.actions.css(header, 'svg');

        if ((await this.driver.actions.count(arrowElement)) === 0) {
            return null;
        }

        const className = await this.driver.actions.getAttribute(arrowElement, 'class');
        if (!className) {
            return null;
        }

        return className.includes('rotateX-180') ? SORT_DIRECTION.DESC : SORT_DIRECTION.ASC;
    }

    async sortBy(name: string, direction: SORT_DIRECTION = SORT_DIRECTION.ASC) {
        // sometimes we get the circle loader
        await this.waitToFinishLoading();

        if ((await this.getSortDirection(name)) === direction) {
            return;
        }

        const header = this.getSortHeader(name);

        await header.click();
        if ((await this.getSortDirection(name)) !== direction) {
            await header.click();
        }
    }

    async verifySharedIconNextToItem(itemName: string, { visible }: { visible: boolean } = { visible: true }) {
        const shareIcon = await this.getItemManageShareButton(itemName);
        const message = `Item "${itemName}" should ${visible ? '' : 'not'} have share icon next to it`;
        if (visible) {
            await this.driver.expect.visible(shareIcon, { message });
        } else {
            await this.driver.expect.hidden(shareIcon, { message });
        }
    }

    async waitUntilThumbnailLoaded(itemName: string, action: () => Promise<void>) {
        await this.driver.expect.visible(this.getThumbnailElementByItemName(itemName), {
            message: `Item "${itemName}" should have thumbnail loaded`,
            timeout: WAIT_FOR_EVENT_LOOP,
        });
        await action();
    }

    async verifyThumbnail(locator: PageLocator) {
        const origin = this.driver.vitestBrowserOrigin;
        const pattern =
            origin && /^http:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(origin)
                ? new RegExp(`^blob:(?:https://|${escape(origin)}/)`)
                : /^blob:https:\/\//;
        await this.driver.expect.attribute(locator, 'src', pattern, {
            message: 'Thumbnail should be present',
        });
    }

    async verifyThumbnailDisplayed(itemName: string) {
        await this.waitUntilThumbnailLoaded(itemName, async () => {
            const thumbnailElement = this.getThumbnailElementByItemName(itemName);
            await this.verifyThumbnail(thumbnailElement);
        });
    }

    async verifyHeadersExist(headers: Record<string, string>) {
        for (const value of Object.values(headers)) {
            await this.driver.expect.visible(this.getHeaderElement(value), {
                message: `Header "${value}" should be visible`,
            });
        }
    }

    async selectAll() {
        await this.driver.actions.setChecked(this.selectAllCheckbox, true);
    }

    async verifySelectAllCheckboxExist() {
        await this.driver.expect.visible(this.selectAllCheckbox, { message: 'Select all checkbox should be present' });
    }

    async verifySorted(
        sortedItems: string[],
        { layout = FileBrowserLayout.List }: { layout?: FileBrowserLayout } = {}
    ) {
        let itemNames;
        switch (layout) {
            case FileBrowserLayout.List:
                itemNames = this.allItems;
                break;
            case FileBrowserLayout.Grid:
                // Grid items are a little bit different, so we need to get name component locator
                itemNames = this.allGridItemsNames;
                break;
        }

        await this.driver.expect.count(itemNames, sortedItems.length, {
            message: `Should have ${sortedItems.length} items`,
        });

        for (const [index, sortedItem] of sortedItems.entries()) {
            await this.driver.expect.text(itemNames.nth(index), sortedItem, {
                message: `Sorting comparison should match item ${index} == ${sortedItem}`,
            });
        }
    }

    sortItems(
        arr: string[],
        arrInvite?: string[],
        { direction = SORT_DIRECTION.ASC }: { direction?: SORT_DIRECTION.ASC | SORT_DIRECTION.DESC } = {}
    ) {
        const arrInviteItem = [];
        const arrFolder = [];
        const arrItem = [];

        for (const item of arr) {
            if (arrInvite?.includes(item)) {
                arrInviteItem.unshift(item);
            } else if (item.includes('.')) {
                arrItem.unshift(item);
            } else {
                arrFolder.unshift(item);
            }
        }

        arrInviteItem.sort((a, b) => (direction === SORT_DIRECTION.ASC ? a.localeCompare(b) : b.localeCompare(a)));
        arrFolder.sort((a, b) => (direction === SORT_DIRECTION.ASC ? a.localeCompare(b) : b.localeCompare(a)));
        arrItem.sort((a, b) => (direction === SORT_DIRECTION.ASC ? a.localeCompare(b) : b.localeCompare(a)));

        return [...arrInviteItem, ...arrFolder, ...arrItem];
    }

    async verifySelectedCount(count: number) {
        await this.driver.expect.text(this.selectAllCheckboxText, `${count} selected`, {
            message: 'Selected count text should match number of selected items',
        });
    }

    async selectGridSort(sortBy: string) {
        await this.sortDropDown.click();
        await this.getSortByGrid(sortBy).click();
    }

    async openAppSwitcher({ expanded }: { expanded: boolean } = { expanded: false }) {
        await this.driver.expect.visible(this.appSwitcher({ expanded }), {
            message: 'App switcher should be visible ',
        });
        await this.appSwitcher({ expanded }).click();
        await this.driver.expect.visible(this.appSwitcher({ expanded: true }), {
            message: 'App switcher should show apps when clicked',
        });
    }

    async verifyAppsAreVisibleAndNamed(appName: string) {
        await this.driver.expect.visible(this.getAppByTitle(appName), { message: `App ${appName} should be visible` });
        await this.driver.expect.text(this.getAppByTitle(appName), new RegExp(escape(appName)), {
            message: `App should contain ${appName} text`,
        });
    }

    /**
     * Finds an item that contains `query` within the visible items.
     */
    async findItemName(query: string) {
        const allItems = await this.getAllItemsName();
        return allItems.find((item) => item.includes(query));
    }

    /**
     * Root font size in px, which the rem-sized list rows scale with.
     */
    async getRootFontSize() {
        return this.driver.actions.step('Get the root font size', () =>
            this.driver.actions.evaluateAll(
                this.scrollContainer,
                () => parseFloat(getComputedStyle(document.documentElement).fontSize),
                undefined
            )
        );
    }

    /**
     * Height of each rendered list row, the vertical centre of the row, its checkbox and its file icon,
     * and how many of its cells cut off their content.
     */
    async getRowsGeometry() {
        return this.driver.actions.step('Measure the list rows', async () => {
            // Measured in one pass: the virtualizer re-renders rows while the root font size changes
            const rows = await this.driver.actions.evaluateAll(
                this.scrollContainer.getByTestId('drive-explorer-row'),
                (elements) => {
                    const centerOf = (element: Element | null) => {
                        if (!element) {
                            return null;
                        }
                        const rect = element.getBoundingClientRect();
                        return rect.top + rect.height / 2;
                    };
                    return elements.map((row) => ({
                        height: row.getBoundingClientRect().height,
                        center: centerOf(row),
                        checkboxCenter: centerOf(row.querySelector('[data-testid="checkbox"] [type="checkbox"]')),
                        iconCenter: centerOf(
                            row.querySelector(
                                '[data-testid="column-name"] [role="img"], [data-testid="column-name"] img'
                            )
                        ),
                        clippedCells: Array.from((row as HTMLTableRowElement).cells).filter(
                            (cell) => cell.scrollHeight > cell.clientHeight + 1
                        ).length,
                    }));
                },
                undefined
            );

            const defined = (value: number | null, name: string) => {
                if (value === null) {
                    throw new Error(`${name} should be rendered`);
                }
                return value;
            };
            return rows.map((row) => ({
                ...row,
                center: defined(row.center, 'Row'),
                checkboxCenter: defined(row.checkboxCenter, 'Row checkbox'),
                iconCenter: defined(row.iconCenter, 'Row icon'),
            }));
        });
    }

    /** Focuses the first item of the list, for keyboard navigation. */
    async focusFirstItem() {
        await this.driver.actions.focus(this.scrollContainer.getByTestId('item-a11y-activator').first());
    }
}
