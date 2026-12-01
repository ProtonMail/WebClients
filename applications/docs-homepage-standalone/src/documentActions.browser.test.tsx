import { page, userEvent } from 'vitest/browser';

import { recentsDependencies, uid } from './mocks/recents';
import {
    activator,
    checkbox,
    documentRow,
    documentsTable,
    openHomepage,
    pickAction,
    selectedCount,
    sidebar,
    tabTo,
} from './test/browser';

const day = 24 * 60 * 60 * 1000;

// Listed in this order, last viewed first.
const projectPlan = { linkId: 'plan', name: 'Project plan', type: 'document' } as const;
const budget = {
    linkId: 'budget',
    name: 'Budget',
    type: 'spreadsheet',
    lastOpened: new Date(Date.now() - 60_000),
} as const;
const roadmap = {
    linkId: 'roadmap',
    name: 'Roadmap',
    type: 'document',
    lastOpened: new Date(Date.now() - 120_000),
} as const;
const teamNotes = {
    linkId: 'notes',
    name: 'Team notes',
    type: 'document',
    sharedBy: 'alice@example.com',
    lastOpened: new Date(Date.now() - 3 * day),
} as const;
const featureFlags = { bulkTrash: true, bulkMove: true };

/** Waits until exactly the rows that show `names` are selected. */
async function expectSelected(names: string[]) {
    for (const name of [projectPlan, budget, roadmap].map((file) => file.name)) {
        if (names.includes(name)) {
            await expect.element(checkbox(name)).toBeChecked();
        } else {
            await expect.element(checkbox(name)).not.toBeChecked();
        }
    }
    if (names.length) {
        await expect.element(selectedCount).toHaveTextContent(`${names.length} selected`);
    } else {
        await expect.element(selectedCount).not.toBeInTheDocument();
    }
}

function openWithFiles(overrides = {}) {
    const dependencies = recentsDependencies([projectPlan, budget, roadmap, teamNotes]);
    openHomepage('/recents', { ...dependencies, featureFlags, ...overrides });
    return dependencies;
}

/** The items of the open three-dot menu, in order. */
async function menuItemNames() {
    await expect.element(page.getByRole('menu')).toBeVisible();
    return page
        .getByRole('menuitem')
        .elements()
        .map((item) => item.textContent);
}

describe('Document actions', () => {
    describe('Menu', () => {
        it('offers every action on the user’s own document', async () => {
            openHomepage('/recents', recentsDependencies([projectPlan]));

            await userEvent.click(documentRow('Project plan').getByRole('button', { name: 'Actions' }));

            expect(await menuItemNames()).toEqual(['Open', 'Share', 'Move', 'Open folder', 'Rename', 'Move to trash']);
        });

        it.each([
            { role: 'admin', items: ['Open', 'Share', 'Open folder'] },
            { role: 'editor', items: ['Open', 'Open folder'] },
            { role: 'viewer', items: ['Open', 'Open folder'] },
        ] as const)('lets a document shared directly as $role be shared only by an admin', async ({ role, items }) => {
            openHomepage('/recents', recentsDependencies([{ ...projectPlan, sharedBy: 'alice@example.com', role }]));

            await userEvent.click(documentRow('Project plan').getByRole('button', { name: 'Actions' }));

            expect(await menuItemNames()).toEqual(items);
        });

        it('offers restoring and deleting a document in the trash', async () => {
            openHomepage('/trash', recentsDependencies([{ ...projectPlan, trashed: true }]));

            await userEvent.click(documentRow('Project plan').getByRole('button', { name: 'Actions' }));

            expect(await menuItemNames()).toEqual(['Restore from trash', 'Delete permanently']);
        });

        it('opens the same menu on a right-click on the row', async () => {
            openHomepage('/recents', recentsDependencies([projectPlan]));

            await userEvent.click(documentRow('Project plan').getByText('Project plan'), { button: 'right' });

            expect(await menuItemNames()).toEqual(['Open', 'Share', 'Move', 'Open folder', 'Rename', 'Move to trash']);
        });

        it('opens the menu from the keyboard, and gives the focus back to the button when Escape closes it', async () => {
            openHomepage('/recents', recentsDependencies([projectPlan]));
            const actions = documentRow('Project plan').getByRole('button', { name: 'Actions' });

            await tabTo(actions);
            await userEvent.keyboard('{Enter}');

            const menu = page.getByRole('menu');
            await expect.element(menu).toBeVisible();
            await vi.waitFor(() => expect(menu.element().contains(document.activeElement)).toBe(true));

            await userEvent.keyboard('{Escape}');

            await expect.element(menu).not.toBeInTheDocument();
            await expect.element(actions).toHaveFocus();
        });

        it('acts on the whole selection from the menu of one of its rows', async () => {
            const dependencies = openWithFiles();
            const trashNodes = vi.spyOn(dependencies.drive, 'trashNodes');
            await userEvent.click(checkbox('Project plan'));
            await userEvent.click(checkbox('Budget'));

            await userEvent.click(activator('Budget'), { button: 'right' });

            await expect.element(page.getByRole('menu')).toBeVisible();
            expect(
                page
                    .getByRole('menuitem')
                    .elements()
                    .map((item) => item.textContent)
            ).toEqual(['Move', 'Move to trash']);
            await expectSelected(['Project plan', 'Budget']);

            await userEvent.click(page.getByRole('menuitem', { name: 'Move to trash' }));

            await expect.element(page.getByRole('status').filter({ hasText: '2 items moved to trash' })).toBeVisible();
            expect(trashNodes).toHaveBeenCalledExactlyOnceWith([uid('plan'), uid('budget')]);
        });
    });

    describe('Open folder', () => {
        it('opens the document’s folder in Drive', async () => {
            // Stubbed, so that no tab opens.
            const open = vi.spyOn(window, 'open').mockReturnValue(null);
            const getAppHref = vi.fn((path: string) => path);
            const shareId = 'plan-share-id';
            const folder = { linkId: 'projects-folder-id', name: 'projects' };
            openHomepage('/recents', {
                ...recentsDependencies([{ ...projectPlan, shareId, path: [folder] }]),
                getAppHref,
            });

            await userEvent.click(documentsTable.getByRole('button', { name: 'Actions' }));
            await userEvent.click(page.getByRole('menuitem', { name: 'Open folder' }));

            const folderPath = `/${shareId}/folder/${folder.linkId}`;
            expect(getAppHref).toHaveBeenCalledWith(folderPath, 'proton-drive');
            expect(open).toHaveBeenCalledExactlyOnceWith(folderPath);
        });
    });

    describe('Rename', () => {
        it('renames a document', async () => {
            const dependencies = recentsDependencies([projectPlan]);
            const renameNode = vi.spyOn(dependencies.drive, 'renameNode');
            openHomepage('/recents', dependencies);

            await userEvent.click(documentsTable.getByRole('button', { name: 'Actions' }));
            await userEvent.click(page.getByRole('menuitem', { name: 'Rename' }));
            await userEvent.fill(documentsTable.getByRole('textbox'), 'Roadmap');
            await userEvent.keyboard('{Enter}');

            await expect.element(documentsTable.getByText('Roadmap', { exact: true })).toBeVisible();
            await expect.element(documentsTable.getByText('Project plan')).not.toBeInTheDocument();
            expect(renameNode).toHaveBeenCalledExactlyOnceWith('volume~plan', 'Roadmap');
            expect(await dependencies.drive.getNode('volume~plan')).toMatchObject({
                name: { ok: true, value: 'Roadmap' },
            });
        });

        it('starts with the whole name selected, so typing replaces it', async () => {
            const dependencies = recentsDependencies([projectPlan]);
            const renameNode = vi.spyOn(dependencies.drive, 'renameNode');
            const reportTelemetry = vi.fn();
            openHomepage('/recents', { ...dependencies, reportTelemetry });

            await pickAction('Project plan', 'Rename');
            const field = documentsTable.getByRole('textbox');
            await expect.element(field).toHaveFocus();
            await expect.element(field).toHaveValue('Project plan');
            const input = field.element() as HTMLInputElement;
            expect([input.selectionStart, input.selectionEnd]).toEqual([0, 'Project plan'.length]);

            await userEvent.keyboard('Roadmap{Enter}');

            expect(renameNode).toHaveBeenCalledExactlyOnceWith('volume~plan', 'Roadmap');
            await expect.element(page.getByRole('status')).toHaveTextContent('"Roadmap" renamed successfully');
            expect(reportTelemetry).toHaveBeenCalledWith('document.renamed');
        });

        it('shows the new name without waiting for Drive’s event', async () => {
            const dependencies = recentsDependencies([projectPlan]);
            // Drive renames it, but its event hasn't come yet.
            vi.spyOn(dependencies.drive, 'renameNode').mockResolvedValue(undefined as never);
            openHomepage('/recents', dependencies);

            await pickAction('Project plan', 'Rename');
            await userEvent.fill(documentsTable.getByRole('textbox'), 'Roadmap');
            await userEvent.keyboard('{Enter}');

            await expect.element(documentsTable.getByText('Roadmap', { exact: true })).toBeVisible();
            await expect.element(documentsTable.getByRole('textbox')).not.toBeInTheDocument();
        });

        it('refuses a name with a slash, and a name of only spaces, and leaves the name box open', async () => {
            const dependencies = recentsDependencies([projectPlan]);
            const renameNode = vi.spyOn(dependencies.drive, 'renameNode');
            openHomepage('/recents', dependencies);
            await pickAction('Project plan', 'Rename');

            for (const [name, error] of [
                ['Plans/2027', 'Name must not contain slashes (/)'],
                ['   ', 'Name must not be empty'],
            ]) {
                await userEvent.fill(documentsTable.getByRole('textbox'), name);
                await userEvent.keyboard('{Enter}');
                await expect.element(page.getByRole('alert').filter({ hasText: error })).toBeVisible();
                await expect.element(documentsTable.getByRole('textbox')).toHaveValue(name);
            }
            expect(renameNode).not.toHaveBeenCalled();
        });

        it('cancels on Escape, without renaming', async () => {
            const dependencies = recentsDependencies([projectPlan]);
            const renameNode = vi.spyOn(dependencies.drive, 'renameNode');
            openHomepage('/recents', dependencies);

            await pickAction('Project plan', 'Rename');
            await userEvent.fill(documentsTable.getByRole('textbox'), 'Roadmap');
            await userEvent.keyboard('{Escape}');

            await expect.element(documentsTable.getByRole('textbox')).not.toBeInTheDocument();
            await expect.element(documentsTable.getByText('Project plan', { exact: true })).toBeVisible();
            expect(renameNode).not.toHaveBeenCalled();
        });

        it('cancels when the field loses the focus, without renaming', async () => {
            const dependencies = recentsDependencies([projectPlan]);
            const renameNode = vi.spyOn(dependencies.drive, 'renameNode');
            openHomepage('/recents', dependencies);

            await pickAction('Project plan', 'Rename');
            await userEvent.fill(documentsTable.getByRole('textbox'), 'Roadmap');
            await userEvent.tab();

            await expect.element(documentsTable.getByRole('textbox')).not.toBeInTheDocument();
            await expect.element(documentsTable.getByText('Project plan', { exact: true })).toBeVisible();
            expect(renameNode).not.toHaveBeenCalled();
        });

        it('keeps a document’s name and shows an error when Drive fails to rename it', async () => {
            const dependencies = recentsDependencies([projectPlan]);
            vi.spyOn(dependencies.drive, 'renameNode').mockRejectedValue(new Error('Drive failed'));
            openHomepage('/recents', dependencies);

            await userEvent.click(documentsTable.getByRole('button', { name: 'Actions' }));
            await userEvent.click(page.getByRole('menuitem', { name: 'Rename' }));
            await userEvent.fill(documentsTable.getByRole('textbox'), 'Roadmap');
            await userEvent.keyboard('{Enter}');

            await expect.element(page.getByRole('alert')).toHaveTextContent('Failed to rename document');
            await expect.element(documentsTable.getByText('Project plan', { exact: true })).toBeVisible();
            await expect.element(documentsTable.getByText('Roadmap')).not.toBeInTheDocument();
        });
    });

    describe('Share', () => {
        it('opens the share modal', async () => {
            openHomepage('/recents', recentsDependencies([projectPlan]));

            await userEvent.click(documentsTable.getByRole('button', { name: 'Actions' }));
            await userEvent.click(page.getByRole('menuitem', { name: 'Share' }));

            await expect.element(page.getByRole('dialog', { name: 'Share' })).toBeVisible();
        });

        it('reports a shared document', async () => {
            const reportTelemetry = vi.fn();
            openHomepage('/recents', { ...recentsDependencies([projectPlan]), reportTelemetry });

            await pickAction('Project plan', 'Share');

            await expect.element(page.getByRole('dialog', { name: 'Share' })).toBeVisible();
            // The standalone page replaces `openShareModal` with its dummy modal, so what it gets isn't checked here.
            expect(reportTelemetry).toHaveBeenCalledWith('document.shared');
        });
    });

    describe('Move', () => {
        it('opens the move modal', async () => {
            openHomepage('/recents', recentsDependencies([projectPlan]));

            await userEvent.click(documentsTable.getByRole('button', { name: 'Actions' }));
            await userEvent.click(page.getByRole('menuitem', { name: 'Move' }));

            await expect.element(page.getByRole('dialog', { name: 'Move' })).toBeVisible();
        });

        it('opens the move modal for the selected documents', async () => {
            const reportTelemetry = vi.fn();
            openWithFiles({ reportTelemetry });
            await userEvent.click(checkbox('Project plan'));
            await userEvent.click(checkbox('Budget'));

            await userEvent.click(page.getByRole('button', { name: 'Move', exact: true }));

            await expect.element(page.getByRole('dialog', { name: 'Move' })).toBeVisible();
            expect(reportTelemetry.mock.calls.filter(([event]) => event === 'document.moved')).toHaveLength(2);
        });

        describe('Moved by the move modal', () => {
            const projects = { linkId: 'projects', name: 'projects' };

            /** Recents with the folder `projects`, whose move modal moves the documents there, as the Docs app's. */
            function openWithMoveModal() {
                const dependencies = recentsDependencies([projectPlan, budget, { ...roadmap, path: [projects] }]);
                openHomepage('/recents', {
                    ...dependencies,
                    featureFlags,
                    openMoveItemsModal: async ({ nodeUids, onMoved }) => {
                        const results = await Array.fromAsync(dependencies.drive.moveNodes(nodeUids, uid('projects')));
                        onMoved?.({ movedUids: results.filter(({ ok }) => ok).map((result) => result.uid) });
                    },
                });
            }

            it('shows a document in its new folder', async () => {
                openWithMoveModal();

                await pickAction('Project plan', 'Move');

                await expect
                    .element(documentRow('Project plan').getByRole('button', { name: 'projects' }))
                    .toBeVisible();
            });

            it('shows the selected documents in their new folder', async () => {
                openWithMoveModal();
                await userEvent.click(checkbox('Project plan'));
                await userEvent.click(checkbox('Budget'));

                await userEvent.click(page.getByRole('button', { name: 'Move', exact: true }));

                await expect
                    .element(documentRow('Project plan').getByRole('button', { name: 'projects' }))
                    .toBeVisible();
                await expect.element(documentRow('Budget').getByRole('button', { name: 'projects' })).toBeVisible();
            });
        });
    });

    describe('Move to trash', () => {
        it('moves a document to the trash, and back with undo', async () => {
            const dependencies = recentsDependencies([projectPlan]);
            const trashNodes = vi.spyOn(dependencies.drive, 'trashNodes');
            const restoreNodes = vi.spyOn(dependencies.drive, 'restoreNodes');
            openHomepage('/recents', dependencies);

            await userEvent.click(documentsTable.getByRole('button', { name: 'Actions' }));
            await userEvent.click(page.getByRole('menuitem', { name: 'Move to trash' }));

            await expect.element(page.getByRole('status').filter({ hasText: 'Document moved to trash' })).toBeVisible();
            await expect.element(documentsTable.getByText('Project plan')).not.toBeInTheDocument();
            expect(trashNodes).toHaveBeenCalledExactlyOnceWith(['volume~plan']);

            await userEvent.click(sidebar.getByRole('link', { name: 'Trash' }));
            await expect.element(documentsTable.getByText('Project plan', { exact: true })).toBeVisible();

            await userEvent.click(page.getByRole('button', { name: 'Undo' }));
            await expect
                .element(page.getByRole('status').filter({ hasText: 'Document restored from trash' }))
                .toBeVisible();
            expect(restoreNodes).toHaveBeenCalledExactlyOnceWith(['volume~plan']);

            await userEvent.click(sidebar.getByRole('link', { name: 'All' }));
            await expect.element(documentsTable.getByText('Project plan', { exact: true })).toBeVisible();
        });

        // The recents empty, the table and its menu go: the homepage itself has to show the document again.
        it('brings the only document back to the recents on undo', async () => {
            openHomepage('/recents', recentsDependencies([projectPlan]));

            await pickAction('Project plan', 'Move to trash');
            await expect.element(documentRow('Project plan')).not.toBeInTheDocument();
            await userEvent.click(page.getByRole('button', { name: 'Undo' }));

            await expect.element(documentRow('Project plan')).toBeVisible();
        });

        it('reports a trashed document', async () => {
            const reportTelemetry = vi.fn();
            openHomepage('/recents', { ...recentsDependencies([projectPlan]), reportTelemetry });

            await pickAction('Project plan', 'Move to trash');

            await expect.element(page.getByRole('status').filter({ hasText: 'Document moved to trash' })).toBeVisible();
            expect(reportTelemetry).toHaveBeenCalledWith('document.trashed');
        });

        it('keeps a document and shows an error when the Drive SDK returns ok: false', async () => {
            const dependencies = recentsDependencies([projectPlan]);
            // Drive reports each node's failure as a result.
            vi.spyOn(dependencies.drive, 'trashNodes').mockImplementation(async function* () {
                yield { uid: 'volume~plan', ok: false, error: new Error('Drive failed') };
            });
            openHomepage('/recents', dependencies);

            await userEvent.click(documentsTable.getByRole('button', { name: 'Actions' }));
            await userEvent.click(page.getByRole('menuitem', { name: 'Move to trash' }));

            await expect.element(page.getByRole('alert')).toHaveTextContent('Failed to trash document');
            await expect.element(documentsTable.getByText('Project plan', { exact: true })).toBeVisible();
        });

        it('keeps a document and shows an error when the Drive SDK throws', async () => {
            const dependencies = recentsDependencies([projectPlan]);
            // The SDK throws as a whole, e.g. when offline.
            vi.spyOn(dependencies.drive, 'trashNodes').mockImplementation(async function* () {
                throw new Error('Network error');
            });
            openHomepage('/recents', dependencies);

            await userEvent.click(documentsTable.getByRole('button', { name: 'Actions' }));
            await userEvent.click(page.getByRole('menuitem', { name: 'Move to trash' }));

            await expect.element(page.getByRole('alert')).toHaveTextContent('Failed to trash document');
            await expect.element(documentsTable.getByText('Project plan', { exact: true })).toBeVisible();
        });

        it('moves the selected documents to the trash in one call, and back with undo', async () => {
            const dependencies = openWithFiles();
            const trashNodes = vi.spyOn(dependencies.drive, 'trashNodes');
            const restoreNodes = vi.spyOn(dependencies.drive, 'restoreNodes');
            await userEvent.click(checkbox('Project plan'));
            await userEvent.click(checkbox('Budget'));

            await userEvent.click(page.getByRole('button', { name: 'Move to trash' }));

            await expect.element(page.getByRole('status').filter({ hasText: '2 items moved to trash' })).toBeVisible();
            expect(trashNodes).toHaveBeenCalledExactlyOnceWith([uid('plan'), uid('budget')]);
            await expect.element(documentRow('Project plan')).not.toBeInTheDocument();
            await expect.element(documentRow('Budget')).not.toBeInTheDocument();
            await expect.element(selectedCount).not.toBeInTheDocument();

            await userEvent.click(page.getByRole('button', { name: 'Undo' }));

            await expect
                .element(page.getByRole('status').filter({ hasText: '2 items restored from trash' }))
                .toBeVisible();
            expect(restoreNodes).toHaveBeenCalledExactlyOnceWith([uid('plan'), uid('budget')]);
            await expect.element(documentRow('Project plan')).toBeVisible();
            await expect.element(documentRow('Budget')).toBeVisible();
        });

        it('keeps the documents selected when Drive fails to trash them all', async () => {
            const dependencies = openWithFiles();
            vi.spyOn(dependencies.drive, 'trashNodes').mockImplementation(async function* (nodeUids: string[]) {
                yield* nodeUids.map((nodeUid) => ({ uid: nodeUid, ok: false, error: new Error('Drive failed') }));
            } as typeof dependencies.drive.trashNodes);
            await userEvent.click(checkbox('Project plan'));
            await userEvent.click(checkbox('Budget'));

            await userEvent.click(page.getByRole('button', { name: 'Move to trash' }));

            await expect.element(page.getByRole('alert')).toHaveTextContent('2 items could not be moved to trash');
            await expectSelected(['Project plan', 'Budget']);
        });

        // A reload would show the loader in place of the table, whose selection then starts empty again.
        it('keeps the documents Drive failed to trash selected, and says how many', async () => {
            const dependencies = openWithFiles();
            const trashNodes = dependencies.drive.trashNodes;
            vi.spyOn(dependencies.drive, 'trashNodes').mockImplementation(async function* ([
                trashed,
                failed,
            ]: string[]) {
                yield* trashNodes([trashed]);
                yield { uid: failed, ok: false, error: new Error('Drive failed') };
            } as typeof trashNodes);
            await userEvent.click(checkbox('Project plan'));
            await userEvent.click(checkbox('Budget'));

            await userEvent.click(page.getByRole('button', { name: 'Move to trash' }));

            await expect.element(page.getByRole('alert')).toHaveTextContent('1 item could not be moved to trash');
            await expect.element(page.getByRole('status').filter({ hasText: '1 item moved to trash' })).toBeVisible();
            await expect.element(documentRow('Project plan')).not.toBeInTheDocument();
            await expect.element(checkbox('Budget')).toBeVisible();
            await expect.element(checkbox('Budget'), { timeout: 2000 }).toBeChecked();
        });
    });

    describe('Restore', () => {
        it('restores a document from the trash, and back to the trash with undo', async () => {
            const dependencies = recentsDependencies([{ ...projectPlan, trashed: true }]);
            const restoreNodes = vi.spyOn(dependencies.drive, 'restoreNodes');
            const trashNodes = vi.spyOn(dependencies.drive, 'trashNodes');
            const reportTelemetry = vi.fn();
            openHomepage('/trash', { ...dependencies, reportTelemetry });

            await pickAction('Project plan', 'Restore from trash');

            await expect
                .element(page.getByRole('status').filter({ hasText: 'Document restored from trash' }))
                .toBeVisible();
            await expect.element(documentsTable.getByText('Project plan')).not.toBeInTheDocument();
            expect(restoreNodes).toHaveBeenCalledExactlyOnceWith(['volume~plan']);
            expect(reportTelemetry).toHaveBeenCalledWith('document.restored');
            await userEvent.click(sidebar.getByRole('link', { name: 'All' }));
            await expect.element(documentsTable.getByText('Project plan', { exact: true })).toBeVisible();

            await userEvent.click(page.getByRole('button', { name: 'Undo' }));

            await expect.element(page.getByRole('status').filter({ hasText: 'Document moved to trash' })).toBeVisible();
            expect(trashNodes).toHaveBeenCalledExactlyOnceWith(['volume~plan']);
            await expect.element(documentsTable.getByText('Project plan')).not.toBeInTheDocument();
        });
    });

    describe('Delete permanently', () => {
        it('deletes a document in the trash permanently', async () => {
            const dependencies = recentsDependencies([{ ...projectPlan, trashed: true }]);
            openHomepage('/trash', dependencies);

            await userEvent.click(documentsTable.getByRole('button', { name: 'Actions' }));
            await userEvent.click(page.getByRole('menuitem', { name: 'Delete permanently' }));
            const dialog = page.getByRole('dialog', { name: 'Delete permanently' });
            await expect.element(dialog).toHaveAccessibleDescription(/permanently delete "Project plan"/);
            await userEvent.click(dialog.getByRole('button', { name: 'Delete permanently' }));

            await expect.element(page.getByRole('status')).toHaveTextContent('Document deleted permanently');
            await expect.element(dialog).not.toBeInTheDocument();
            await expect.element(documentsTable.getByText('Project plan')).not.toBeInTheDocument();
            expect(await dependencies.drive.getNode('volume~plan')).toBeUndefined();
        });

        // Drive's `node_deleted` event can come late, or not at all.
        it('removes a deleted document from the trash without waiting for Drive’s event', async () => {
            const dependencies = recentsDependencies([{ ...projectPlan, trashed: true }]);
            // Drive deletes it, but its events don't come.
            dependencies.eventSubscriber.initialize = async () => {};
            openHomepage('/trash', dependencies);

            await pickAction('Project plan', 'Delete permanently');
            await userEvent.click(page.getByRole('dialog').getByRole('button', { name: 'Delete permanently' }));

            await expect.element(page.getByRole('status')).toHaveTextContent('Document deleted permanently');
            await expect.element(documentsTable.getByText('Project plan'), { timeout: 2000 }).not.toBeInTheDocument();
        });

        it.each(['Cancel', 'Escape'])('keeps a document in the trash when %s closes the delete dialog', async (how) => {
            const dependencies = recentsDependencies([{ ...projectPlan, trashed: true }]);
            const deleteNodes = vi.spyOn(dependencies.drive, 'deleteNodes');
            openHomepage('/trash', dependencies);

            await pickAction('Project plan', 'Delete permanently');
            const dialog = page.getByRole('dialog', { name: 'Delete permanently' });
            await expect.element(dialog).toBeVisible();
            if (how === 'Cancel') {
                await userEvent.click(dialog.getByRole('button', { name: 'Cancel' }));
            } else {
                await userEvent.keyboard('{Escape}');
            }

            await expect.element(dialog).not.toBeInTheDocument();
            await expect.element(documentsTable.getByText('Project plan', { exact: true })).toBeVisible();
            expect(deleteNodes).not.toHaveBeenCalled();
        });

        it('keeps a document in the trash and shows an error when Drive fails to delete it', async () => {
            const dependencies = recentsDependencies([{ ...projectPlan, trashed: true }]);
            vi.spyOn(dependencies.drive, 'deleteNodes').mockImplementation(async function* () {
                yield { uid: 'volume~plan', ok: false, error: new Error('Drive failed') };
            });
            openHomepage('/trash', dependencies);

            await userEvent.click(documentsTable.getByRole('button', { name: 'Actions' }));
            await userEvent.click(page.getByRole('menuitem', { name: 'Delete permanently' }));
            await userEvent.click(page.getByRole('dialog').getByRole('button', { name: 'Delete permanently' }));

            await expect.element(page.getByRole('alert')).toHaveTextContent('Failed to delete document');
            await expect.element(documentsTable.getByText('Project plan', { exact: true })).toBeVisible();
        });
    });
});
