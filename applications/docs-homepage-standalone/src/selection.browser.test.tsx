import { type Locator, commands, page, userEvent } from 'vitest/browser';

import { recentsDependencies } from './mocks/recents';
import { activator, checkbox, documentRow, openHomepage, selectedCount, sidebar } from './test/browser';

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

const selectAll = page.getByRole('checkbox', { name: 'Select all' });

/** Taps `target` with a finger. */
function tap(target: Locator) {
    return commands.tap(target.selector);
}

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

describe('Selection', () => {
    it('selects rows with their checkboxes, and all of them with "Select all"', async () => {
        openWithFiles();

        await userEvent.click(checkbox('Budget'));

        await expectSelected(['Budget']);
        await expect.element(selectAll).toBePartiallyChecked();

        // Unlike Drive's selection store, which selects every row from a partial selection.
        await userEvent.click(selectAll);

        await expectSelected([]);
        await expect.element(selectAll).not.toBeChecked();

        await userEvent.click(selectAll);

        await expectSelected(['Project plan', 'Budget', 'Roadmap']);
        await expect.element(selectAll).toBeChecked();
    });

    it('has no checkbox for a document shared directly, which can’t be trashed', async () => {
        openWithFiles();

        await expect.element(documentRow('Team notes')).toBeVisible();
        await expect.element(checkbox('Team notes')).not.toBeInTheDocument();
    });

    it('selects a row on a click, without opening it', async () => {
        const open = vi.spyOn(window, 'open').mockReturnValue(null);
        openWithFiles();

        await userEvent.click(activator('Project plan'));
        await expectSelected(['Project plan']);
        await expect.element(activator('Project plan')).toHaveAttribute('aria-pressed', 'true');

        await userEvent.click(activator('Budget'));
        await expectSelected(['Budget']);
        expect(open).not.toHaveBeenCalled();
    });

    it('toggles a row’s selection on Space, without opening it', async () => {
        const open = vi.spyOn(window, 'open').mockReturnValue(null);
        openWithFiles();
        await userEvent.click(activator('Project plan'));
        await expect.element(activator('Project plan')).toHaveFocus();

        await userEvent.keyboard(' ');
        await expectSelected([]);
        await userEvent.keyboard(' ');
        await expectSelected(['Project plan']);
        expect(open).not.toHaveBeenCalled();
    });

    it('selects a range on a shift-click, and toggles a row on a ctrl-click', async () => {
        openWithFiles();

        await userEvent.click(activator('Project plan'));
        await userEvent.click(activator('Roadmap'), { modifiers: ['Shift'] });
        await expectSelected(['Project plan', 'Budget', 'Roadmap']);

        await userEvent.click(activator('Budget'), { modifiers: ['ControlOrMeta'] });
        await expectSelected(['Project plan', 'Roadmap']);
    });

    it('selects a range on a shift-click on a checkbox', async () => {
        openWithFiles();

        await userEvent.click(checkbox('Project plan'));
        await userEvent.click(checkbox('Roadmap'), { modifiers: ['Shift'] });

        await expectSelected(['Project plan', 'Budget', 'Roadmap']);
    });

    it('selects only the row a right-click opens the menu of, when it wasn’t selected', async () => {
        openWithFiles();
        await userEvent.click(checkbox('Project plan'));
        await userEvent.click(checkbox('Budget'));

        await userEvent.click(activator('Roadmap'), { button: 'right' });

        await expect.element(page.getByRole('menuitem', { name: 'Rename' })).toBeVisible();
        await expectSelected(['Roadmap']);
    });

    it('clears the selection on Escape', async () => {
        openWithFiles();
        await userEvent.click(checkbox('Project plan'));
        await userEvent.click(checkbox('Budget'));
        await expectSelected(['Project plan', 'Budget']);

        await userEvent.keyboard('{Escape}');

        await expectSelected([]);
    });

    it('moves the focus between rows with the arrow keys, Home and End', async () => {
        openWithFiles();
        await userEvent.click(activator('Project plan'));

        await userEvent.keyboard('{ArrowDown}');
        await expect.element(activator('Budget')).toHaveFocus();
        await userEvent.keyboard('{End}');
        await expect.element(activator('Team notes')).toHaveFocus();
        await userEvent.keyboard('{ArrowUp}');
        await expect.element(activator('Roadmap')).toHaveFocus();
        await userEvent.keyboard('{Home}');
        await expect.element(activator('Project plan')).toHaveFocus();
    });

    it('clears the selection when the filter changes', async () => {
        openWithFiles();
        await userEvent.click(checkbox('Project plan'));
        await expectSelected(['Project plan']);

        await userEvent.click(sidebar.getByRole('link', { name: 'Documents' }));
        await expect.element(documentRow('Budget')).not.toBeInTheDocument();

        await expect.element(checkbox('Project plan')).not.toBeChecked();
        await expect.element(selectedCount).not.toBeInTheDocument();
    });

    it('clears the selection when the search changes', async () => {
        openWithFiles();
        await userEvent.click(checkbox('Project plan'));
        await expectSelected(['Project plan']);

        await userEvent.fill(page.getByRole('textbox', { name: 'Search recents' }), 'p');
        await expect.element(documentRow('Budget')).not.toBeInTheDocument();

        await expect.element(checkbox('Project plan')).not.toBeChecked();
        await expect.element(selectedCount).not.toBeInTheDocument();
    });

    describe('On a touch screen', () => {
        // Narrow, where the selection controls move to the table's head.
        beforeEach(async () => {
            await page.viewport(600, 800);
        });

        afterEach(async () => {
            await page.viewport(1280, 720);
        });

        // The table hides its "Created by" column, by which `documentRow` finds it.
        const row = (name: string) => page.getByRole('main').getByRole('row').filter({ hasText: name });
        const narrowActivator = (name: string) => row(name).getByTestId('row-activator');

        it('selects a row on a tap, trashes it from the table’s head, and opens a row on a double tap', async () => {
            const open = vi.spyOn(window, 'open').mockReturnValue(null);
            openWithFiles();

            await tap(narrowActivator('Project plan'));
            await expect.element(selectedCount).toHaveTextContent('1 selected');
            expect(open).not.toHaveBeenCalled();

            const trashButton = page.getByRole('columnheader').first().getByRole('button', { name: 'Move to trash' });
            await tap(trashButton);
            await expect.element(page.getByRole('status').filter({ hasText: 'moved to trash' })).toBeVisible();
            await expect.element(row('Project plan')).not.toBeInTheDocument();

            await tap(narrowActivator('Budget'));
            await tap(narrowActivator('Budget'));
            expect(open).toHaveBeenCalledExactlyOnceWith('/sheet?mode=open&volumeId=volume&linkId=budget');
        });
    });
});
