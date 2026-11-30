import { page, userEvent } from 'vitest/browser';

import { recentsDependencies } from './mocks/recents';
import {
    documentRows,
    documentsTable,
    expectRowsInOrder,
    openHomepage,
    searchField,
    sidebarLink,
} from './test/browser';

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
const trashedReport = { linkId: 'report', name: 'Old report', type: 'document', trashed: true } as const;
const lastViewedOrder = ['Project plan', 'Budget', 'Agenda'];
const nameOrder = ['Agenda', 'Budget', 'Project plan'];

describe('Search', () => {
    it('searches the recents by name, in any case', async () => {
        openHomepage('/recents', recentsDependencies([projectPlan, budget]));
        const search = page.getByRole('textbox', { name: 'Search recents' });

        await userEvent.fill(search, 'PLAN');

        await expect.element(documentRows.filter({ hasText: 'Budget' })).not.toBeInTheDocument();
        await expect.element(documentRows.filter({ hasText: 'Project plan' })).toBeVisible();
        expect(documentRows.elements()).toHaveLength(1);

        await userEvent.fill(search, 'Roadmap');

        await expect.element(page.getByText('No recent documents match your search.')).toBeVisible();
        await expect.element(documentRows).not.toBeInTheDocument();
    });

    it('searches within the filter, with a placeholder that names it', async () => {
        openHomepage('/recents?type=spreadsheet', recentsDependencies(files));
        const search = searchField('Search recent spreadsheets');
        await expect.element(search).toHaveAttribute('placeholder', 'Search recent spreadsheets');

        await userEvent.fill(search, 'e');

        // Agenda and Project plan match too, but aren't spreadsheets.
        await expectRowsInOrder(['Budget']);
    });

    it('shows that nothing matches, and the recents again once cleared', async () => {
        openHomepage('/recents', recentsDependencies(files));
        await expectRowsInOrder(lastViewedOrder);

        await userEvent.fill(searchField(), 'Roadmap');

        await expect.element(page.getByText('No recent documents match your search.')).toBeVisible();
        await expect.element(documentRows).not.toBeInTheDocument();

        await userEvent.clear(searchField());

        await expectRowsInOrder(lastViewedOrder);
    });

    it('clears on Escape, and keeps the filter', async () => {
        const { history } = openHomepage('/recents?type=document&q=plan', recentsDependencies(files));
        await expectRowsInOrder(['Project plan']);

        await userEvent.click(searchField('Search recent documents'));
        await userEvent.keyboard('{Escape}');

        await expect.element(searchField('Search recent documents')).toHaveValue('');
        await expectRowsInOrder(['Project plan', 'Agenda']);
        expect(history.entries).toEqual(['/recents?type=document']);
    });

    it('searches with `q`, and shows the search in the field', async () => {
        openHomepage('/recents?q=plan', recentsDependencies(files));

        await expect.element(searchField()).toHaveValue('plan');
        await expectRowsInOrder(['Project plan']);
        await expect.element(documentsTable.getByText('Search results', { exact: true })).toBeVisible();
    });

    it('decodes special characters in the search', async () => {
        openHomepage(
            '/recents?q=R%26D+plan',
            recentsDependencies([...files, { linkId: 'rnd', name: 'R&D plan', type: 'document' }])
        );

        await expect.element(searchField()).toHaveValue('R&D plan');
        await expectRowsInOrder(['R&D plan']);
    });

    it('combines the search, the filter and the sort of the address it opens at', async () => {
        openHomepage('/recents?q=a&type=document', recentsDependencies(files));

        await expect.element(searchField('Search recent documents')).toHaveValue('a');
        // Search results are by name, whatever the sort.
        await expectRowsInOrder(['Agenda', 'Project plan']);
    });

    it('replaces the current history entry as the user types', async () => {
        const { history } = openHomepage('/recents', recentsDependencies(files));
        await expectRowsInOrder(lastViewedOrder);

        await userEvent.type(searchField(), 'plan');

        await expectRowsInOrder(['Project plan']);
        expect(history.entries).toEqual(['/recents?q=plan']);
    });

    it('drops the search from the address when the field is emptied', async () => {
        const { history } = openHomepage('/recents?q=plan&sort=name', recentsDependencies(files));
        await expectRowsInOrder(['Project plan']);

        await userEvent.clear(searchField());

        await expectRowsInOrder(nameOrder);
        expect(history.entries).toEqual(['/recents?sort=name']);
    });

    it('keeps the address’s parameters it doesn’t know', async () => {
        const { history } = openHomepage('/recents?utm_source=mail', recentsDependencies(files));
        await expectRowsInOrder(lastViewedOrder);

        await userEvent.fill(searchField(), 'plan');

        expect(history.location).toBe('/recents?utm_source=mail&q=plan');
    });

    it('goes from the trash to the recents in a new history entry, and Back returns to the trash', async () => {
        const { history } = openHomepage('/trash', recentsDependencies([...files, trashedReport]));
        await expectRowsInOrder(['Old report']);

        await userEvent.type(searchField(), 'plan');

        await expectRowsInOrder(['Project plan']);
        await expect.element(searchField()).toHaveValue('plan');
        await expect.element(searchField()).toHaveFocus();
        await expect.element(sidebarLink('All')).toHaveAttribute('aria-current', 'page');
        expect(history.entries).toEqual(['/trash', '/recents?q=plan']);

        history.back();

        await expectRowsInOrder(['Old report']);
        await expect.element(searchField()).toHaveValue('');
    });

    it('follows the host’s Back and Forward in the field', async () => {
        const { history } = openHomepage('/recents', recentsDependencies(files));
        await expectRowsInOrder(lastViewedOrder);
        history.push('/recents?q=budget');
        await expect.element(searchField()).toHaveValue('budget');
        await expectRowsInOrder(['Budget']);

        history.back();

        await expect.element(searchField()).toHaveValue('');
        await expectRowsInOrder(lastViewedOrder);

        history.forward();

        await expect.element(searchField()).toHaveValue('budget');
        await expectRowsInOrder(['Budget']);
    });

    it('starts as a button on a narrow screen, which turns into a field', async () => {
        await page.viewport(600, 800);
        onTestFinished(() => page.viewport(1280, 720));
        // The table hides its "Created by" column, by which `documentsTable` finds it.
        const main = page.getByRole('main');
        openHomepage('/recents', recentsDependencies([projectPlan, budget]));
        await expect.element(main.getByText('Budget')).toBeVisible();
        await expect.element(page.getByRole('textbox', { name: 'Search recents' })).not.toBeInTheDocument();

        await userEvent.click(page.getByRole('button', { name: 'Search recents' }));

        const search = page.getByRole('textbox', { name: 'Search recents' });
        await expect.element(search).toHaveFocus();
        await userEvent.keyboard('plan');

        await expect.element(main.getByText('Budget')).not.toBeInTheDocument();
        await expect.element(main.getByText('Project plan')).toBeVisible();
    });
});
