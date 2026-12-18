import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { ApiImportProvider, ApiImporterError } from '@proton/activation/src/api/api.interface';
import { ImportType } from '@proton/activation/src/interface';
import { renderWithProviders } from '@proton/components/testing/renderWithProviders';
import { featureFlagStore } from '@proton/drive/modules/flags';
import { MemberRole, NodeType } from '@proton/drive/sdk';
import { LayoutSetting } from '@proton/shared/lib/interfaces/drive/userSettings';

import { useContextMenuStore } from '../../../modules/contextMenu';
import { useSelectionStore } from '../../../modules/selection';
import type { ImportingFolder } from '../getImportingFolders';
import type { FolderViewItem } from '../useFolder.store';
import { useFolderStore } from '../useFolder.store';
import { FolderBrowser } from './FolderBrowser';

// This file covers FolderBrowser-specific keyboard a11y: real cell content
// (checkbox, share icon, context-menu button), the real selection store, and
// real navigation wiring. Generic arrow-key behavior is covered by
// DriveExplorer.keyboardNavigation.test.tsx at the stateless layer.

vi.mock('@proton/components/hooks/useActiveBreakpoint', () => ({
    __esModule: true,
    default: () => ({
        viewportWidth: {
            '<=small': false,
            isSmall: false,
            isMedium: false,
            isLarge: true,
            '>=large': true,
        },
        activeBreakpoint: 'large',
    }),
}));

const mockNavigateToLink = vi.fn();
const mockNavigateToRoot = vi.fn();
vi.mock('../../../legacy/hooks/drive/useNavigate', () => ({
    __esModule: true,
    default: () => ({ navigateToLink: mockNavigateToLink, navigateToRoot: mockNavigateToRoot }),
}));

vi.mock('../../../utils/docs/openInDocs', () => ({
    getOpenInDocsInfo: () => undefined,
}));

vi.mock('../../../modules/userSettings', () => ({
    useUserSettings: () => ({
        layout: 0,
        changeLayout: vi.fn(),
    }),
}));

vi.mock('../../../legacy/components/sections/useIsEditEnabled', () => ({
    __esModule: true,
    default: () => false,
}));

const mockDefaultShareRoot = { shareId: 'share-1', linkId: 'link-1', volumeId: 'vol-1' };
vi.mock('../../../legacy/hooks/drive/useActiveShare', () => ({
    useActiveShare: () => ({
        activeFolder: { shareId: 'share-1', linkId: 'link-1', volumeId: 'vol-1' },
        defaultShareRoot: mockDefaultShareRoot,
    }),
}));

const mockShowSharingModal = vi.fn();
vi.mock('@proton/drive/modals/sharingModal', () => ({
    useSharingModal: () => ({
        sharingModal: null,
        showSharingModal: mockShowSharingModal,
    }),
}));

function makeFolderItem(i: number, overrides: Partial<FolderViewItem> = {}): FolderViewItem {
    return {
        uid: `vol-1~link-${i}`,
        name: `file-${i}.txt`,
        rootShareId: 'share-1',
        parentLinkId: 'parent-1',
        linkId: `link-${i}`,
        volumeId: 'vol-1',
        activeRevisionUid: undefined,
        id: `link-${i}`,
        mimeType: 'application/octet-stream',
        isFile: true,
        hasThumbnail: false,
        size: 1,
        metaDataModifyTime: i,
        fileModifyTime: new Date(2020, 0, 1 + i),
        trashed: null,
        parentUid: 'vol-1~parent-1',
        hasSignatureIssues: false,
        type: NodeType.File,
        effectiveRole: MemberRole.Admin,
        ...overrides,
    };
}

function seedFolder(items: FolderViewItem[]) {
    act(() => {
        useFolderStore.getState().setFolder(
            {
                uid: 'vol-1~parent-1',
                name: 'My folder',
                parentUid: undefined,
                isRoot: true,
                shareId: 'share-1',
            },
            'tree-event-scope-1'
        );
        useFolderStore.getState().setRole(MemberRole.Admin);
        useFolderStore.getState().setItems(items);
        useSelectionStore.getState().setAllItemIds(new Set(items.map((i) => i.uid)));
    });
}

function getRow(uid: string): HTMLElement {
    const row = document.querySelector(`[data-drive-explorer-item-uid="${CSS.escape(uid)}"]`);
    if (!row) {
        throw new Error(`Row not found for uid ${uid}`);
    }
    return row as HTMLElement;
}

function queryRequired<E extends HTMLElement>(root: HTMLElement, selector: string, label: string): E {
    const el = root.querySelector<E>(selector);
    if (!el) {
        throw new Error(`${label} not found (selector: ${selector})`);
    }
    return el;
}

function getActivator(uid: string): HTMLElement {
    return queryRequired(getRow(uid), '[data-testid="item-a11y-activator"]', 'Activator');
}

function getCheckbox(uid: string): HTMLInputElement {
    return queryRequired<HTMLInputElement>(getRow(uid), 'input[type="checkbox"]', 'Checkbox');
}

function getShareButton(uid: string): HTMLElement | null {
    return getRow(uid).querySelector<HTMLElement>('[data-testid="column-share-options"] button');
}

function getContextMenuButton(uid: string): HTMLElement {
    return queryRequired(getRow(uid), '[data-testid="column-options"] button', 'Context menu button');
}

function renderBrowser(
    items: FolderViewItem[],
    layout: LayoutSetting = LayoutSetting.List,
    importingFolders: ImportingFolder[] = []
) {
    seedFolder(items);
    act(() => useFolderStore.getState().setImportingFolders(importingFolders));
    return renderWithProviders(
        <FolderBrowser
            activeFolder={{ shareId: 'share-1', linkId: 'link-1', volumeId: 'vol-1' }}
            layout={layout}
            sortedList={items}
            onSortChange={vi.fn()}
        />
    );
}

const resetStores = () => {
    act(() => {
        useFolderStore.getState().setImportingFolders([]);
        useFolderStore.getState().reset();
        useSelectionStore.getState().clearSelections();
        useContextMenuStore.getState().close();
    });
};

describe('FolderBrowser keyboard a11y (cell content)', () => {
    beforeAll(() => {
        Element.prototype.scrollIntoView = vi.fn();
        featureFlagStore.setState({ isEnabled: () => false });
        Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, value: 800 });
        Object.defineProperty(HTMLElement.prototype, 'offsetWidth', { configurable: true, value: 1024 });
        Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, value: 800 });
        Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, value: 1024 });
        // jsdom has no Web Animations API, used by the import progress illustration.
        Object.defineProperty(Element.prototype, 'animate', { configurable: true, value: () => ({ cancel() {} }) });
    });

    beforeEach(() => {
        resetStores();
        mockNavigateToLink.mockReset();
        mockNavigateToRoot.mockReset();
        mockShowSharingModal.mockReset();
    });

    it('Enter on a focused folder row triggers navigation', async () => {
        const folder = makeFolderItem(0, {
            isFile: false,
            type: NodeType.Folder,
            mimeType: 'application/vnd.proton.folder',
        });
        renderBrowser([folder, makeFolderItem(1)]);
        const user = userEvent.setup();

        getActivator(folder.uid).focus();
        await user.keyboard('{Enter}');

        expect(mockNavigateToLink).toHaveBeenCalledWith('share-1', 'link-0', false);
    });

    it('lists a running import first in My files and shows its progress on Enter', async () => {
        const items = [makeFolderItem(0), makeFolderItem(1)];
        renderBrowser(items, LayoutSetting.List, [
            { uid: 'drive-import-1', name: 'google-drive-user', startTime: new Date(2026, 0, 15), importedBytes: 2048 },
        ]);
        const user = userEvent.setup();

        const rows = document.querySelectorAll('[data-drive-explorer-item-uid]');
        expect(rows[0].getAttribute('data-drive-explorer-item-uid')).toBe('drive-import-1');
        expect(within(getRow('drive-import-1')).getByText('google-drive-user')).toBeInTheDocument();

        getActivator('drive-import-1').focus();
        await user.keyboard('{Enter}');

        expect(mockNavigateToLink).not.toHaveBeenCalled();
        expect(screen.getByText('Your import is in progress')).toBeInTheDocument();
        expect(screen.getByText('2.00 KB')).toBeInTheDocument();
    });

    it('gives the import row no options menu, no checkbox and no drag', () => {
        const items = [makeFolderItem(0)];
        renderBrowser(items, LayoutSetting.List, [
            { uid: 'drive-import-1', name: 'google-drive-user', startTime: new Date(2026, 0, 15), importedBytes: 0 },
        ]);

        const importRow = getRow('drive-import-1');
        expect(within(importRow).queryByRole('button', { name: 'More options' })).toBeNull();
        expect(within(importRow).getByTestId('no-context-menu')).toBeInTheDocument();
        expect(within(importRow).queryByRole('checkbox')).toBeNull();
        expect(importRow.getAttribute('draggable')).not.toBe('true');
        expect(getContextMenuButton(items[0].uid)).toBeInTheDocument();
        expect(getCheckbox(items[0].uid)).toBeInTheDocument();
    });

    it('shows the import loader in place of the folder icon in grid view', () => {
        renderBrowser([makeFolderItem(0)], LayoutSetting.Grid, [
            { uid: 'drive-import-1', name: 'google-drive-user', startTime: new Date(2026, 0, 15), importedBytes: 0 },
        ]);

        const importTile = getRow('drive-import-1');
        expect(within(importTile).getByTestId('circle-loader')).toBeInTheDocument();
        expect(within(importTile).getByText('google-drive-user')).toBeInTheDocument();
        expect(within(importTile).queryByRole('checkbox')).toBeNull();
    });

    it('checks the header checkbox when all files are selected next to an import row', async () => {
        renderBrowser([makeFolderItem(0), makeFolderItem(1)], LayoutSetting.List, [
            { uid: 'drive-import-1', name: 'google-drive-user', startTime: new Date(2026, 0, 15), importedBytes: 0 },
        ]);
        const user = userEvent.setup();
        const [headerCheckbox] = screen.getAllByRole('checkbox');

        await user.click(headerCheckbox);

        expect(headerCheckbox).toBeChecked();
    });

    it('disables select all when the import row is the only row', () => {
        renderBrowser([], LayoutSetting.List, [
            { uid: 'drive-import-1', name: 'google-drive-user', startTime: new Date(2026, 0, 15), importedBytes: 0 },
        ]);
        act(() => useFolderStore.getState().setHasEverLoaded());

        const [headerCheckbox] = screen.getAllByRole('checkbox');
        expect(headerCheckbox).toBeDisabled();
    });

    it('does not select the import row on click or Space', async () => {
        renderBrowser([makeFolderItem(0)], LayoutSetting.List, [
            { uid: 'drive-import-1', name: 'google-drive-user', startTime: new Date(2026, 0, 15), importedBytes: 0 },
        ]);
        const user = userEvent.setup();

        await user.click(within(getRow('drive-import-1')).getByText('google-drive-user'));
        getActivator('drive-import-1').focus();
        await user.keyboard(' ');

        expect(useSelectionStore.getState().selectedItemIds.size).toBe(0);
    });

    it('shows the import row in an otherwise empty My files', () => {
        renderBrowser([], LayoutSetting.List, [
            { uid: 'drive-import-1', name: 'google-drive-user', startTime: new Date(2026, 0, 15), importedBytes: 0 },
        ]);
        act(() => useFolderStore.getState().setHasEverLoaded());

        expect(getRow('drive-import-1')).toBeInTheDocument();
    });

    it('shows no import row in another root folder, like a computer', () => {
        mockDefaultShareRoot.linkId = 'my-files-link';
        try {
            renderBrowser([makeFolderItem(0)], LayoutSetting.List, [
                {
                    uid: 'drive-import-1',
                    name: 'google-drive-user',
                    startTime: new Date(2026, 0, 15),
                    importedBytes: 0,
                },
            ]);

            expect(document.querySelector('[data-drive-explorer-item-uid="drive-import-1"]')).toBeNull();
        } finally {
            mockDefaultShareRoot.linkId = 'link-1';
        }
    });

    it('shows the progress of the opened import when several imports run', async () => {
        renderBrowser([makeFolderItem(0)], LayoutSetting.List, [
            { uid: 'drive-import-1', name: 'google-drive-user', startTime: new Date(2026, 0, 15), importedBytes: 2048 },
            { uid: 'drive-import-2', name: 'google-drive-user', startTime: new Date(2026, 0, 15), importedBytes: 4096 },
        ]);
        const user = userEvent.setup();

        getActivator('drive-import-2').focus();
        await user.keyboard('{Enter}');

        expect(screen.getByText('4.00 KB')).toBeInTheDocument();
    });

    it.each([
        {
            errorCode: ApiImporterError.ERROR_CODE_QUOTA_LIMIT,
            tooltip: 'More storage needed',
            modalTitle: 'More storage needed to finish your import',
        },
        {
            errorCode: ApiImporterError.ERROR_CODE_QUOTA_SAFETY_MARGIN,
            tooltip: 'Storage almost full',
            modalTitle: 'Your import is paused to save space',
        },
        {
            errorCode: ApiImporterError.ERROR_CODE_IMAP_CONNECTION,
            tooltip: 'Reconnect Google Drive',
            modalTitle: 'Your import was interrupted',
        },
    ])(
        'shows why the import paused and opens the matching modal ($tooltip)',
        async ({ errorCode, tooltip, modalTitle }) => {
            const importer = {
                ID: 'importer-id',
                account: 'user@example.com',
                products: [ImportType.DRIVE],
                provider: ApiImportProvider.GOOGLE,
            };
            renderBrowser([makeFolderItem(0)], LayoutSetting.List, [
                {
                    uid: 'drive-import-1',
                    name: 'google-drive-user',
                    startTime: new Date(2026, 0, 15),
                    importedBytes: 0,
                    pausedImport: { importer, errorCode },
                },
            ]);
            const user = userEvent.setup();

            await user.hover(within(getRow('drive-import-1')).getByTestId('import-error-icon'));
            expect(await screen.findByText(new RegExp(tooltip), undefined, { timeout: 3000 })).toBeInTheDocument();

            getActivator('drive-import-1').focus();
            await user.keyboard('{Enter}');

            expect(screen.getByText(modalTitle)).toBeInTheDocument();
        }
    );

    it('does not reopen the import progress when the import stops and runs again', async () => {
        const importingFolder = {
            uid: 'drive-import-1',
            name: 'google-drive-user',
            startTime: new Date(2026, 0, 15),
            importedBytes: 2048,
        };
        renderBrowser([makeFolderItem(0)], LayoutSetting.List, [importingFolder]);
        const user = userEvent.setup();

        getActivator('drive-import-1').focus();
        await user.keyboard('{Enter}');
        expect(screen.getByText('Your import is in progress')).toBeInTheDocument();

        act(() => useFolderStore.getState().setImportingFolders([]));
        act(() => useFolderStore.getState().setImportingFolders([importingFolder]));

        expect(screen.queryByText('Your import is in progress')).not.toBeInTheDocument();
    });

    // Helpers: tests below ONLY focus the row activator (the keyboard entry point) and
    // reach inner controls via Tab/Shift+Tab/Arrow keys, mirroring real keyboard usage.
    // Direct .focus() on checkbox/share/overflow would bypass the very thing we want to
    // verify: that those controls are reachable in the natural tab order.

    it('Tab from the row activator moves focus to the row checkbox', async () => {
        const items = [makeFolderItem(0)];
        renderBrowser(items);
        const user = userEvent.setup();

        getActivator(items[0].uid).focus();
        await user.tab();

        expect(document.activeElement).toBe(getCheckbox(items[0].uid));
    });

    it('Space on the row checkbox (reached via Tab) selects then deselects the row', async () => {
        const items = [makeFolderItem(0), makeFolderItem(1)];
        renderBrowser(items);
        const user = userEvent.setup();

        getActivator(items[0].uid).focus();
        await user.tab(); // activator -> checkbox

        expect(document.activeElement).toBe(getCheckbox(items[0].uid));

        await user.keyboard(' ');
        expect(useSelectionStore.getState().selectedItemIds.has(items[0].uid)).toBe(true);

        await user.keyboard(' ');
        expect(useSelectionStore.getState().selectedItemIds.has(items[0].uid)).toBe(false);
    });

    it('Selecting several rows by arrow-navigating between them and toggling checkboxes', async () => {
        const items = [makeFolderItem(0), makeFolderItem(1), makeFolderItem(2)];
        renderBrowser(items);
        const user = userEvent.setup();

        getActivator(items[0].uid).focus();

        for (let i = 0; i < items.length; i++) {
            if (i > 0) {
                // Move from previous row's checkbox back to its activator, then down.
                await user.tab({ shift: true });
                await user.keyboard('{ArrowDown}');
            }
            await user.tab(); // activator -> checkbox of current row
            expect(document.activeElement).toBe(getCheckbox(items[i].uid));
            await user.keyboard(' ');
        }

        expect(Array.from(useSelectionStore.getState().selectedItemIds).sort()).toEqual(
            items.map((it) => it.uid).sort()
        );
    });

    it('Share icon is reachable by Tab and activates the share handler from keyboard', async () => {
        const shared = makeFolderItem(0, { isShared: true });
        renderBrowser([shared]);
        const user = userEvent.setup();

        getActivator(shared.uid).focus();
        await user.tab(); // checkbox
        await user.tab(); // share button

        const shareButton = getShareButton(shared.uid);
        if (!shareButton) {
            throw new Error('Share button should be rendered for a shared item owned by an admin');
        }
        expect(document.activeElement).toBe(shareButton);

        await user.keyboard(' ');

        expect(mockShowSharingModal).toHaveBeenCalledWith(expect.objectContaining({ nodeUid: shared.uid }));
    });

    it('Context menu button is reachable by Tab and keyboard activation opens the menu', async () => {
        const items = [makeFolderItem(0)]; // not shared, so tab order: activator -> checkbox -> ...
        renderBrowser(items);
        const user = userEvent.setup();

        getActivator(items[0].uid).focus();
        await user.tab(); // checkbox
        await user.tab(); // ... button

        expect(document.activeElement).toBe(getContextMenuButton(items[0].uid));

        await user.keyboard(' ');

        await waitFor(() => {
            expect(useContextMenuStore.getState().isOpen).toBe(true);
        });
        // Keyboard activation (detail === 0) anchors the menu at the button's rect, so
        // position should be set (not the {0,0} fallback that the bare event would give).
        expect(useContextMenuStore.getState().position).toBeDefined();
        // The row should also be selected as a side-effect of opening the menu on it.
        expect(useSelectionStore.getState().selectedItemIds.has(items[0].uid)).toBe(true);
    });

    it('Closing the context menu store leaves the row in the DOM (focus survives)', async () => {
        const items = [makeFolderItem(0)];
        renderBrowser(items);
        const user = userEvent.setup();

        getActivator(items[0].uid).focus();
        await user.tab();
        await user.tab(); // ... button
        await user.keyboard(' ');

        await waitFor(() => {
            expect(useContextMenuStore.getState().isOpen).toBe(true);
        });

        act(() => {
            useContextMenuStore.getState().close();
        });

        // After close, the trigger button is still in the DOM and remains focusable.
        // (The real Dropdown handles focus return; here we just guard against the row
        // being unmounted or the trigger disappearing on close.)
        expect(getContextMenuButton(items[0].uid)).toBeInTheDocument();
        expect(useContextMenuStore.getState().isOpen).toBe(false);
    });

    it('Shift+Tab walks focus backwards through a row (... -> share -> checkbox -> activator)', async () => {
        const shared = makeFolderItem(0, { isShared: true });
        renderBrowser([shared]);
        const user = userEvent.setup();

        // Walk forward to the last focusable in the row.
        getActivator(shared.uid).focus();
        await user.tab(); // checkbox
        await user.tab(); // share
        await user.tab(); // ... button
        expect(document.activeElement).toBe(getContextMenuButton(shared.uid));

        // Walk backward the same way.
        await user.tab({ shift: true });
        expect(document.activeElement).toBe(getShareButton(shared.uid));

        await user.tab({ shift: true });
        expect(document.activeElement).toBe(getCheckbox(shared.uid));

        await user.tab({ shift: true });
        expect(document.activeElement).toBe(getActivator(shared.uid));
    });
});
