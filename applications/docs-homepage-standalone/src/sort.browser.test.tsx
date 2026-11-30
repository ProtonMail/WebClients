import { page, userEvent } from 'vitest/browser';

import { recentsDependencies } from './mocks/recents';
import { expectRowsInOrder, openHomepage } from './test/browser';

// The homepage owns its query parameters and asks the host to navigate: some tests read the host's history.

const day = 24 * 60 * 60 * 1000;
// Last viewed first is Project plan, Budget, Agenda; by name it's Agenda, Budget, Project plan.
const projectPlan = { linkId: 'plan', name: 'Project plan', type: 'document' } as const;
const budget = {
    linkId: 'budget',
    name: 'Budget',
    type: 'spreadsheet',
    lastOpened: new Date(Date.now() - day),
} as const;
const agenda = {
    linkId: 'agenda',
    name: 'Agenda',
    type: 'document',
    lastOpened: new Date(Date.now() - 3 * day),
} as const;
const files = [projectPlan, budget, agenda];
const lastViewedOrder = ['Project plan', 'Budget', 'Agenda'];
const nameOrder = ['Agenda', 'Budget', 'Project plan'];

const teamNotes = { linkId: 'notes', name: 'Team notes', type: 'document', sharedBy: 'alice@example.com' } as const;
// In a folder, in My files' root and shared with me: each sort orders them differently.
const placedFiles = [
    { ...budget, path: [{ linkId: 'finance', name: 'finance' }], lastOpened: new Date(Date.now() - 3 * day) },
    { ...projectPlan, path: [] },
    { ...teamNotes, lastOpened: new Date(Date.now() - day) },
];
const placedLastViewedOrder = ['Project plan', 'Team notes', 'Budget'];

async function sortBy(option: string) {
    await userEvent.click(page.getByRole('button', { name: 'Change sort order' }));
    await userEvent.click(page.getByRole('menuitem', { name: option }));
}

describe('Sort', () => {
    it('lists the recents last viewed first', async () => {
        openHomepage('/recents', recentsDependencies(placedFiles));

        await expectRowsInOrder(placedLastViewedOrder);
    });

    it('sorts the recents by name', async () => {
        openHomepage('/recents', recentsDependencies(placedFiles));
        await expectRowsInOrder(placedLastViewedOrder);

        await sortBy('Name');

        await expectRowsInOrder(['Budget', 'Project plan', 'Team notes']);
    });

    it('sorts the recents by location: My files’ root, its folders, then shared with me', async () => {
        openHomepage('/recents', recentsDependencies(placedFiles));
        await expectRowsInOrder(placedLastViewedOrder);

        await sortBy('Location');

        await expectRowsInOrder(['Project plan', 'Budget', 'Team notes']);
    });

    it('sorts the recents by who created them: My files first, then shared with me by owner', async () => {
        // A single file in My files: the user's files all have the same owner, so their order is a tie.
        const agenda = { linkId: 'agenda', name: 'Agenda', type: 'document', sharedBy: 'bob@example.com' } as const;
        openHomepage(
            '/recents',
            recentsDependencies([
                { ...projectPlan, lastOpened: new Date(Date.now() - 3 * day) },
                { ...teamNotes, lastOpened: new Date(Date.now() - day) },
                agenda,
            ])
        );
        await expectRowsInOrder(['Agenda', 'Team notes', 'Project plan']);

        await sortBy('Created by');

        await expectRowsInOrder(['Project plan', 'Team notes', 'Agenda']);
    });

    it('sorts by name at `sort=name`, and checks that option in the sort menu', async () => {
        const { history } = openHomepage('/recents?sort=name', recentsDependencies(files));

        await expectRowsInOrder(nameOrder);
        expect(history.location).toBe('/recents?sort=name');

        await userEvent.click(page.getByRole('button', { name: 'Change sort order' }));

        const nameOption = page.getByRole('menuitem', { name: 'Name' });
        await expect.element(nameOption).toBeVisible();
        expect(nameOption.element().querySelector('svg')).not.toBeNull();
        expect(page.getByRole('menuitem', { name: 'Last viewed first' }).element().querySelector('svg')).toBeNull();
    });

    it('drops an unknown sort from the address, in place, and sorts last viewed first', async () => {
        const { history } = openHomepage('/recents?sort=bogus&type=document', recentsDependencies(files));

        await expectRowsInOrder(['Project plan', 'Agenda']);
        await vi.waitFor(() => expect(history.entries).toEqual(['/recents?type=document']));
    });

    it('drops the default sort from the address, in place', async () => {
        const { history } = openHomepage('/recents?sort=viewed', recentsDependencies(files));

        await expectRowsInOrder(lastViewedOrder);
        await vi.waitFor(() => expect(history.entries).toEqual(['/recents']));
    });

    it('replaces the current history entry', async () => {
        const { history } = openHomepage('/recents?type=document', recentsDependencies(files));
        await expectRowsInOrder(['Project plan', 'Agenda']);

        await sortBy('Name');

        await expectRowsInOrder(['Agenda', 'Project plan']);
        expect(history.entries).toEqual(['/recents?type=document&sort=name']);

        await sortBy('Last viewed first');

        await expectRowsInOrder(['Project plan', 'Agenda']);
        expect(history.entries).toEqual(['/recents?type=document']);
    });

    it('keeps the address’s parameters it doesn’t know', async () => {
        const { history } = openHomepage('/recents?utm_source=mail', recentsDependencies(files));
        await expectRowsInOrder(lastViewedOrder);

        await sortBy('Location');

        expect(history.location).toBe('/recents?utm_source=mail&sort=location');
    });

    it('follows the host’s Back and Forward', async () => {
        const { history } = openHomepage('/recents', recentsDependencies(files));
        await expectRowsInOrder(lastViewedOrder);
        history.push('/recents?sort=name');
        await expectRowsInOrder(nameOrder);

        history.back();

        await expectRowsInOrder(lastViewedOrder);

        history.forward();

        await expectRowsInOrder(nameOrder);
    });
});
