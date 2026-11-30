import { page, userEvent } from 'vitest/browser';

import { recentsDependencies } from './mocks/recents';
import {
    countedRecents,
    deferred,
    documentRow,
    documentRows,
    documentsTable,
    expectRowsInOrder,
    openHomepage,
    reloadButton,
    searchField,
    sidebar,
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

/** The sidebar's root: the column, or the drawer on narrow viewports. */
function sidebarRoot() {
    return document.querySelector<HTMLElement>('.homepage-root [data-expanded]')!;
}

/** The sidebar's drawer, which leaves the accessibility tree while closed, so `sidebar` no longer finds it. */
function drawer() {
    return page.elementLocator(sidebarRoot());
}

/**
 * Clicks `link` with a modifier or another button, as a user opening it in a new tab, and returns whether the
 * homepage prevented the browser's default. The test prevents it afterwards, so that no tab opens.
 */
function modifiedClick(link: Element, init: MouseEventInit) {
    let defaultPrevented: boolean | undefined;
    // On the window, so it runs after React's listener on the root.
    const listener = (event: Event) => {
        defaultPrevented = event.defaultPrevented;
        event.preventDefault();
    };
    window.addEventListener('click', listener, { once: true });
    link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ...init }));
    return defaultPrevented;
}

describe('Sidebar', () => {
    describe('Views and filters', () => {
        it('opens on recents, empty, and goes to the trash from the sidebar', async () => {
            openHomepage();

            await expect.element(page.getByRole('main')).toBeVisible();
            await expect
                .element(page.getByText('Create end-to-end encrypted documents and spreadsheets.'))
                .toBeVisible();

            await userEvent.click(sidebar.getByRole('link', { name: 'Trash' }));

            await expect.element(page.getByText('There are no documents in the trash.')).toBeVisible();
        });

        it('shows only documents in the documents section', async () => {
            openHomepage('/recents', recentsDependencies([projectPlan, budget]));
            await expect.element(documentRows.filter({ hasText: 'Budget' })).toBeVisible();

            await userEvent.click(sidebar.getByRole('link', { name: 'Documents' }));

            await expect.element(documentRows.filter({ hasText: 'Budget' })).not.toBeInTheDocument();
            await expect.element(documentRows.filter({ hasText: 'Project plan' })).toBeVisible();
            expect(documentRows.elements()).toHaveLength(1);
        });

        it('shows only spreadsheets in the spreadsheets section', async () => {
            openHomepage('/recents', recentsDependencies([projectPlan, budget]));
            await expect.element(documentRows.filter({ hasText: 'Project plan' })).toBeVisible();

            await userEvent.click(sidebar.getByRole('link', { name: 'Spreadsheets' }));

            await expect.element(documentRows.filter({ hasText: 'Project plan' })).not.toBeInTheDocument();
            await expect.element(documentRows.filter({ hasText: 'Budget' })).toBeVisible();
            expect(documentRows.elements()).toHaveLength(1);
        });

        it('titles the table after the sidebar’s filter', async () => {
            openHomepage('/recents', recentsDependencies([projectPlan, budget]));
            await expect.element(documentsTable).toMatchTextContent(/^Recents/);

            await userEvent.click(sidebar.getByRole('link', { name: 'Documents' }));
            await expect.element(documentsTable).toMatchTextContent(/^Recent documents/);

            await userEvent.click(sidebar.getByRole('link', { name: 'Spreadsheets' }));
            await expect.element(documentsTable).toMatchTextContent(/^Recent spreadsheets/);
        });

        it('shows the empty state when no recent matches the filter', async () => {
            openHomepage('/recents?type=spreadsheet', recentsDependencies([projectPlan]));

            await expect
                .element(page.getByText('Create end-to-end encrypted documents and spreadsheets.'))
                .toBeVisible();
        });

        it('links each view and filter to its address on the host', async () => {
            openHomepage('/recents', recentsDependencies(files));

            await expect.element(sidebarLink('All')).toHaveAttribute('href', '/recents');
            await expect.element(sidebarLink('Documents')).toHaveAttribute('href', '/recents?type=document');
            await expect.element(sidebarLink('Spreadsheets')).toHaveAttribute('href', '/recents?type=spreadsheet');
            await expect.element(sidebarLink('Trash')).toHaveAttribute('href', '/trash');
        });

        it('keeps the search and sort in the filters’ addresses, and drops them from the trash’s', async () => {
            openHomepage('/recents?sort=name&q=a', recentsDependencies(files));

            await expect.element(sidebarLink('All')).toHaveAttribute('href', '/recents?sort=name&q=a');
            await expect
                .element(sidebarLink('Documents'))
                .toHaveAttribute('href', '/recents?sort=name&q=a&type=document');
            await expect.element(sidebarLink('Trash')).toHaveAttribute('href', '/trash');
        });

        it('marks the current view and filter', async () => {
            const { history } = openHomepage('/recents', recentsDependencies(files));
            await expect.element(sidebarLink('All')).toHaveAttribute('aria-current', 'page');

            await userEvent.click(sidebarLink('Spreadsheets'));

            await expect.element(sidebarLink('Spreadsheets')).toHaveAttribute('aria-current', 'page');
            await expect.element(sidebarLink('All')).not.toHaveAttribute('aria-current');
            expect(history.location).toBe('/recents?type=spreadsheet');

            await userEvent.click(sidebarLink('Trash'));

            await expect.element(sidebarLink('Trash')).toHaveAttribute('aria-current', 'page');
            await expect.element(sidebarLink('Spreadsheets')).not.toHaveAttribute('aria-current');
        });

        it('pushes a history entry for each link, so that Back returns to the previous filter and view', async () => {
            const { history } = openHomepage('/recents', recentsDependencies([...files, trashedReport]));
            await expect.element(documentRow('Budget')).toBeVisible();

            await userEvent.click(sidebarLink('Documents'));
            await expect.element(documentRow('Budget')).not.toBeInTheDocument();
            await userEvent.click(sidebarLink('Trash'));
            await expect.element(documentRow('Old report')).toBeVisible();

            expect(history.entries).toEqual(['/recents', '/recents?type=document', '/trash']);

            history.back();

            await expect.element(documentRow('Project plan')).toBeVisible();
            await expect.element(documentRow('Old report')).not.toBeInTheDocument();
            await expect.element(documentRow('Budget')).not.toBeInTheDocument();
            await expect.element(sidebarLink('Documents')).toHaveAttribute('aria-current', 'page');

            history.back();

            await expect.element(documentRow('Budget')).toBeVisible();
            await expect.element(sidebarLink('All')).toHaveAttribute('aria-current', 'page');

            history.forward();
            history.forward();

            await expect.element(documentRow('Old report')).toBeVisible();
            await expect.element(sidebarLink('Trash')).toHaveAttribute('aria-current', 'page');
        });

        it('replaces the current history entry when a link leads to the current address', async () => {
            const { history } = openHomepage('/recents?type=document', recentsDependencies(files));
            await expect.element(documentRow('Project plan')).toBeVisible();

            await userEvent.click(sidebarLink('Documents'));
            await userEvent.click(sidebarLink('Documents'));

            expect(history.entries).toEqual(['/recents?type=document']);
        });

        it('goes to the trash without the search, sort and filter', async () => {
            const { history } = openHomepage('/recents?sort=name&type=document&q=plan', recentsDependencies(files));
            await expect.element(documentRow('Project plan')).toBeVisible();

            await userEvent.click(sidebarLink('Trash'));

            expect(history.location).toBe('/trash');
            await expect.element(page.getByText('There are no documents in the trash.')).toBeVisible();
        });

        it('keeps the search and sort when the filter changes', async () => {
            const { history } = openHomepage('/recents?sort=name', recentsDependencies(files));
            await expectRowsInOrder(nameOrder);

            await userEvent.click(sidebarLink('Documents'));

            expect(history.location).toBe('/recents?sort=name&type=document');
            await expectRowsInOrder(['Agenda', 'Project plan']);

            await userEvent.fill(searchField('Search recent documents'), 'plan');
            await userEvent.click(sidebarLink('All'));

            expect(history.location).toBe('/recents?sort=name&q=plan');
            await expect.element(searchField()).toHaveValue('plan');
            await expectRowsInOrder(['Project plan']);
        });

        it('leaves a modified or middle click on a link to the browser, which opens the address in a new tab', async () => {
            const { history } = openHomepage('/recents', recentsDependencies(files));
            const documents = await sidebarLink('Documents').findElement();

            expect(modifiedClick(documents, { ctrlKey: true })).toBe(false);
            expect(modifiedClick(documents, { metaKey: true })).toBe(false);
            expect(modifiedClick(documents, { shiftKey: true })).toBe(false);
            expect(modifiedClick(documents, { button: 1 })).toBe(false);

            expect(history.entries).toEqual(['/recents']);
            await expect.element(sidebarLink('All')).toHaveAttribute('aria-current', 'page');
            await expect.element(documentRow('Budget')).toBeVisible();
        });

        it('follows a plain click on a link in the page, without the browser following it', async () => {
            const { history } = openHomepage('/recents', recentsDependencies(files));
            const documents = await sidebarLink('Documents').findElement();

            expect(modifiedClick(documents, {})).toBe(true);

            expect(history.entries).toEqual(['/recents', '/recents?type=document']);
        });

        it('follows the host’s Back and Forward between filters, with the table’s label', async () => {
            const { history } = openHomepage('/recents', recentsDependencies(files));
            await expect.element(documentsTable.getByText('Recents', { exact: true })).toBeVisible();
            history.push('/recents?type=spreadsheet');
            await expect.element(documentsTable.getByText('Recent spreadsheets', { exact: true })).toBeVisible();
            await expectRowsInOrder(['Budget']);

            history.back();

            await expect.element(documentsTable.getByText('Recents', { exact: true })).toBeVisible();
            await expectRowsInOrder(lastViewedOrder);
            await expect.element(sidebarLink('All')).toHaveAttribute('aria-current', 'page');
        });

        it('opens on documents at `type=document`', async () => {
            openHomepage('/recents?type=document', recentsDependencies(files));

            await expectRowsInOrder(['Project plan', 'Agenda']);
            await expect.element(documentsTable.getByText('Recent documents', { exact: true })).toBeVisible();
            await expect.element(sidebarLink('Documents')).toHaveAttribute('aria-current', 'page');
            await expect.element(searchField('Search recent documents')).toBeVisible();
        });

        it('opens on spreadsheets at `type=spreadsheet`', async () => {
            openHomepage('/recents?type=spreadsheet', recentsDependencies(files));

            await expectRowsInOrder(['Budget']);
            await expect.element(documentsTable.getByText('Recent spreadsheets', { exact: true })).toBeVisible();
            await expect.element(searchField('Search recent spreadsheets')).toBeVisible();
        });

        // Unlike an unknown sort, an unknown type would filter every document out.
        it('drops an unknown type from the address, in place, and shows every document', async () => {
            const { history } = openHomepage('/recents?type=pdf', recentsDependencies(files));

            await expect.element(documentRow('Project plan'), { timeout: 1000 }).toBeVisible();
            expect(history.entries).toEqual(['/recents']);
        });

        it('opens on the recents at an address with parameters it doesn’t know, and keeps them', async () => {
            const { history } = openHomepage('/recents?utm_source=mail', recentsDependencies(files));

            await expectRowsInOrder(lastViewedOrder);
            expect(history.entries).toEqual(['/recents?utm_source=mail']);
        });

        it('shows the whole trash at `/trash?q=…`, without the search', async () => {
            openHomepage('/trash?q=plan', recentsDependencies([...files, trashedReport]));

            await expectRowsInOrder(['Old report']);
            await expect.element(documentsTable.getByText('Trash', { exact: true }).first()).toBeVisible();
            await expect.element(searchField()).toHaveValue('');
            await expect.element(sidebarLink('Trash')).toHaveAttribute('aria-current', 'page');
        });
    });

    describe('New document', () => {
        it('offers a new document and a new spreadsheet, each in a new tab of the editor', async () => {
            openHomepage('/recents', { getAppHref: (path, app) => `https://${app}.example${path}` });

            // Not clicked: the links would open a tab.
            await userEvent.click(page.getByRole('button', { name: 'New', exact: true }));

            const newDocument = page.getByRole('menuitem', { name: 'New document' });
            await expect.element(newDocument).toHaveAttribute('href', 'https://proton-docs.example/doc');
            await expect.element(newDocument).toHaveAttribute('target', '_blank');
            const newSpreadsheet = page.getByRole('menuitem', { name: 'New spreadsheet' });
            await expect.element(newSpreadsheet).toHaveAttribute('href', 'https://proton-docs.example/sheet');
            await expect.element(newSpreadsheet).toHaveAttribute('target', '_blank');
        });
    });

    describe('Storage and version', () => {
        it('shows the storage used, which links to the upgrade, and the app version', async () => {
            openHomepage();

            const meter = page.getByRole('meter');
            await expect.element(meter).toHaveAttribute('aria-valuenow', '25');
            const storage = page.getByRole('link', { name: '512.00 MB / 2.00 GB' });
            await expect.element(storage).toHaveAttribute('href', '#');
            await expect.element(page.getByRole('button', { name: 'Proton Docs 0.4.8.6' })).toBeVisible();
        });

        it('copies the app’s full version', async () => {
            const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
            openHomepage();

            await userEvent.click(page.getByRole('button', { name: 'Proton Docs 0.4.8.6' }));

            expect(writeText).toHaveBeenCalledExactlyOnceWith('0.4.8.6+standalone');
            await expect
                .element(
                    page.getByRole('status').filter({ hasText: 'Version number successfully copied to clipboard' })
                )
                .toBeVisible();
        });

        it('shows the storage as text without an upgrade', async () => {
            openHomepage('/recents', { storage: { usedSpace: 1.8 * 1024 ** 3, maxSpace: 2 * 1024 ** 3 } });

            await expect.element(page.getByRole('meter')).toHaveAttribute('aria-valuenow', '90');
            await expect.element(page.getByText('1.80 GB')).toBeVisible();
            await expect.element(page.getByRole('link', { name: /1.80 GB/ })).not.toBeInTheDocument();
        });

        it('shows no storage without it, or with no space at all', async () => {
            const homepage = openHomepage('/recents', { storage: undefined });
            await expect.element(sidebar).toBeVisible();
            await expect.element(page.getByRole('meter')).not.toBeInTheDocument();

            homepage.rerender({ storage: { usedSpace: 0, maxSpace: 0 } });

            await expect.element(sidebar).toBeVisible();
            await expect.element(page.getByRole('meter')).not.toBeInTheDocument();
        });
    });

    describe('Drive link', () => {
        it('links to Drive in a new tab', async () => {
            openHomepage('/recents', { getAppHref: (path, app) => `https://${app}.example${path}` });

            const drive = sidebar.getByRole('link', { name: 'Go to Proton Drive' });
            await expect.element(drive).toHaveAttribute('href', 'https://proton-drive.example/');
            await expect.element(drive).toHaveAttribute('target', '_blank');
        });
    });

    describe('Reload', () => {
        it('reloads the recents', async () => {
            const dependencies = recentsDependencies([projectPlan]);
            const api = vi.spyOn(dependencies, 'api');
            openHomepage('/recents', dependencies);
            await expect.element(documentRow('Project plan')).toBeVisible();
            const calls = api.mock.calls.length;

            await userEvent.click(sidebar.getByRole('button', { name: 'Update recent documents' }));

            await expect
                .element(page.getByRole('status').filter({ hasText: 'Recent documents updated' }))
                .toBeVisible();
            expect(api.mock.calls.length).toBe(calls + 1);
            await expect.element(documentRow('Project plan')).toBeVisible();
        });

        it('reloads the recents from the trash, and goes to them', async () => {
            const dependencies = recentsDependencies([projectPlan]);
            const api = vi.spyOn(dependencies, 'api');
            const homepage = openHomepage('/trash', dependencies);
            await expect.element(page.getByText('There are no documents in the trash.')).toBeVisible();

            await userEvent.click(sidebar.getByRole('button', { name: 'Update recent documents' }));

            await expect.element(documentRow('Project plan')).toBeVisible();
            await expect
                .element(page.getByRole('status').filter({ hasText: 'Recent documents updated' }))
                .toBeVisible();
            expect(homepage.history.location).toBe('/recents');
            expect(api).toHaveBeenCalled();
        });

        // Going to the trash aborts the recents' load.
        it('stays usable after the user leaves the recents while they load', async () => {
            const gate = deferred();
            openHomepage('/recents', countedRecents([projectPlan], gate.promise));
            await expect.element(reloadButton).toBeDisabled();

            await userEvent.click(sidebar.getByRole('link', { name: 'Trash' }));
            gate.resolve();

            await expect.element(page.getByText('There are no documents in the trash.')).toBeVisible();
            await expect.element(reloadButton, { timeout: 1000 }).toBeEnabled();
        });
    });

    describe('Drawer', () => {
        // The table hides its "Created by" column, by which `documentsTable` finds it.
        const main = page.getByRole('main');

        beforeEach(async () => {
            await page.viewport(600, 800);
        });

        afterEach(async () => {
            await page.viewport(1280, 720);
        });

        it('hides the sidebar in a drawer on a narrow screen, which the menu button opens over a backdrop', async () => {
            openHomepage('/recents', recentsDependencies([projectPlan]));
            await expect.element(main.getByText('Project plan')).toBeVisible();
            await expect.element(drawer()).not.toBeVisible();

            await userEvent.click(page.getByRole('button', { name: 'Open navigation' }));

            await expect.element(drawer()).toBeVisible();
            expect(sidebarRoot().dataset.expanded).toBe('true');
            // The backdrop, under the drawer: a click on it closes the drawer.
            const backdrop = document.querySelector<HTMLElement>('.z-\\[799\\]')!;
            expect(getComputedStyle(backdrop).display).toBe('block');

            await userEvent.click(page.elementLocator(backdrop), { position: { x: 500, y: 400 } });

            await expect.element(drawer()).not.toBeVisible();
            expect(sidebarRoot().dataset.expanded).toBe('false');
        });

        it('keeps the keyboard focus in the open drawer', async () => {
            openHomepage('/recents', recentsDependencies([projectPlan]));
            await userEvent.click(page.getByRole('button', { name: 'Open navigation' }));
            await expect.element(drawer()).toBeVisible();
            const root = sidebarRoot();
            expect(root.contains(document.activeElement)).toBe(true);

            const reached = new Set<Element>();
            for (let tabs = 0; tabs < 25; tabs++) {
                await userEvent.tab();
                expect(root.contains(document.activeElement)).toBe(true);
                reached.add(document.activeElement!);
            }
            // Around and back: through the drawer's links, not stuck on one.
            expect(reached.size).toBeGreaterThan(5);

            for (let tabs = 0; tabs < 10; tabs++) {
                await userEvent.tab({ shift: true });
                expect(root.contains(document.activeElement)).toBe(true);
            }
        });

        it('closes the drawer when a link in it is followed', async () => {
            openHomepage('/recents', recentsDependencies([projectPlan]));
            await userEvent.click(page.getByRole('button', { name: 'Open navigation' }));

            await userEvent.click(sidebar.getByRole('link', { name: 'Trash' }));

            await expect.element(drawer()).not.toBeVisible();
            await expect.element(page.getByText('There are no documents in the trash.')).toBeVisible();
        });
    });
});
