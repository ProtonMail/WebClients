import { type Locator, page, userEvent } from 'vitest/browser';

import { recentsDependencies } from './mocks/recents';
import { documentRow, documentsTable, openHomepage, tabTo } from './test/browser';

const projectPlan = {
    linkId: 'plan',
    name: 'Project plan',
    type: 'document',
    path: [{ linkId: 'projects', name: 'projects' }],
} as const;

// The module's `--background-norm`, in light and dark mode (HomepageStyleScope.css).
const lightBackground = 'rgb(255, 255, 255)';

const darkBackground = 'rgb(22, 20, 28)';

function backgroundOf(locator: Locator) {
    return getComputedStyle(locator.element()).backgroundColor;
}

/** Whether `locator`'s element is inside the module's style root, where its CSS variables and shims apply. */
function isInStyleScope(locator: Locator) {
    return locator.element().closest('.homepage-root') !== null;
}

describe('Appearance', () => {
    describe('Theme', () => {
        afterEach(() => {
            document.documentElement.removeAttribute('data-theme-mode');
        });

        it('follows the host’s theme mode on <html>, and back', async () => {
            openHomepage('/recents', recentsDependencies([projectPlan]));
            await expect.element(documentRow('Project plan')).toBeVisible();
            const table = documentsTable.element().parentElement!;
            expect(getComputedStyle(table).backgroundColor).toBe(lightBackground);

            document.documentElement.setAttribute('data-theme-mode', 'dark');

            await vi.waitFor(() => expect(getComputedStyle(table).backgroundColor).toBe(darkBackground));
            await userEvent.click(documentRow('Project plan').getByRole('button', { name: 'Actions' }));
            await expect.element(page.getByRole('menu')).toBeVisible();
            expect(backgroundOf(page.getByRole('menu'))).toBe(darkBackground);
            await userEvent.keyboard('{Escape}');

            document.documentElement.setAttribute('data-theme-mode', 'light');

            await vi.waitFor(() => expect(getComputedStyle(table).backgroundColor).toBe(lightBackground));
        });

        it('switches the empty state’s illustration with the theme', async () => {
            openHomepage();
            await expect
                .element(page.getByText('Create end-to-end encrypted documents and spreadsheets.'))
                .toBeVisible();
            const illustration = page.elementLocator(page.getByRole('main').element().querySelector('img')!);
            await expect.element(illustration).toHaveAttribute('src', expect.stringContaining('empty-state-recents'));

            document.documentElement.setAttribute('data-theme-mode', 'dark');

            await expect.element(illustration).toHaveAttribute('src', expect.stringContaining('emptyStateRecentsDark'));

            document.documentElement.removeAttribute('data-theme-mode');

            await expect.element(illustration).toHaveAttribute('src', expect.stringContaining('empty-state-recents'));
        });
    });

    describe('Popups', () => {
        // Ariakit portals them to the end of <body> unless HomepageStyleScope's portal root takes them, and outside the
        // root they'd lose the module's variables: transparent menus, unstyled dialogs.
        it('renders the document menu inside the style scope, with its background', async () => {
            openHomepage('/recents', recentsDependencies([projectPlan]));

            await userEvent.click(documentRow('Project plan').getByRole('button', { name: 'Actions' }));

            const menu = page.getByRole('menu');
            await expect.element(menu).toBeVisible();
            expect(isInStyleScope(menu)).toBe(true);
            expect(backgroundOf(menu)).toBe(lightBackground);
        });

        it('renders the sort menu and the new menu inside the style scope', async () => {
            openHomepage('/recents', recentsDependencies([projectPlan]));

            await userEvent.click(page.getByRole('button', { name: 'Change sort order' }));
            const sortMenu = page.getByRole('menu');
            await expect.element(sortMenu).toBeVisible();
            expect(isInStyleScope(sortMenu)).toBe(true);
            expect(backgroundOf(sortMenu)).toBe(lightBackground);
            await userEvent.keyboard('{Escape}');
            await expect.element(sortMenu).not.toBeInTheDocument();

            await userEvent.click(page.getByRole('button', { name: 'New', exact: true }));
            const newMenu = page.getByRole('menu');
            await expect.element(newMenu).toBeVisible();
            expect(isInStyleScope(newMenu)).toBe(true);
            expect(backgroundOf(newMenu)).toBe(lightBackground);
        });

        it('renders tooltips inside the style scope', async () => {
            openHomepage('/recents', recentsDependencies([projectPlan]));

            await tabTo(documentRow('Project plan').getByRole('button', { name: 'projects' }));

            const tooltip = page.getByRole('tooltip');
            await expect.element(tooltip).toHaveTextContent('projects');
            expect(isInStyleScope(tooltip)).toBe(true);
        });

        it('renders the delete dialog inside the style scope, above the page', async () => {
            openHomepage('/trash', recentsDependencies([{ ...projectPlan, trashed: true }]));

            await userEvent.click(documentRow('Project plan').getByRole('button', { name: 'Actions' }));
            await userEvent.click(page.getByRole('menuitem', { name: 'Delete permanently' }));

            const dialog = page.getByRole('dialog', { name: 'Delete permanently' });
            await expect.element(dialog).toBeVisible();
            expect(isInStyleScope(dialog)).toBe(true);
            expect(backgroundOf(dialog)).toBe(lightBackground);
            // In the middle of the viewport, not in the flow of the page.
            expect(getComputedStyle(dialog.element()).position).toBe('fixed');
        });
    });

    describe('Page around it', () => {
        it('sets its variables and shims only inside its root', async () => {
            openHomepage('/recents', recentsDependencies([projectPlan]));
            await expect.element(documentRow('Project plan')).toBeVisible();
            const outside = document.createElement('div');
            outside.className = 'flex text-ellipsis absolute';
            document.body.append(outside);

            try {
                expect(getComputedStyle(document.documentElement).getPropertyValue('--background-norm')).toBe('');
                expect(getComputedStyle(document.body).getPropertyValue('--text-norm')).toBe('');
                // HomepageStyleScope.css's shims of Proton's utilities stop at the root.
                const style = getComputedStyle(outside);
                expect(style.flexWrap).toBe('nowrap');
                expect(style.overflow).toBe('visible');
                expect(style.zIndex).toBe('auto');
            } finally {
                outside.remove();
            }
        });

        it('removes its image preloads from <head> when it closes', async () => {
            const preloads = () => document.head.querySelectorAll('link[rel="preload"][as="image"]');
            const homepage = openHomepage();
            await expect.element(page.getByRole('main')).toBeVisible();
            expect(preloads()).toHaveLength(2);

            homepage.unmount();

            expect(preloads()).toHaveLength(0);
        });
    });
});
