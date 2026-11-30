import { defaultHomepageMessages } from 'proton-docs/homepage';

import { recentsDependencies } from './mocks/recents';
import { countedRecents, documentRow, openHomepage, sidebar } from './test/browser';

const projectPlan = { linkId: 'plan', name: 'Project plan', type: 'document' } as const;
const budget = { linkId: 'budget', name: 'Budget', type: 'spreadsheet' } as const;

describe('Language and region', () => {
    it('lists the dates in the host’s locale and clock', async () => {
        // A Friday afternoon. Only `Date` is faked: timers stay real for the user events and the homepage's waits.
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date(2026, 10, 27, 15, 0));
        onTestFinished(() => {
            vi.useRealTimers();
        });
        openHomepage('/recents', {
            ...recentsDependencies([
                // Over 12 hours ago: the time.
                { ...projectPlan, lastOpened: new Date(2026, 10, 27, 2, 30) },
                // Earlier this month: the date.
                { ...budget, lastOpened: new Date(2026, 10, 7, 10, 0) },
            ]),
            dateFormat: { localeCode: 'fr-FR', hourCycle: 'h23' },
        });

        await expect.element(documentRow('Project plan')).toMatchTextContent('02:30');
        await expect.element(documentRow('Budget')).toMatchTextContent('7 nov.');
    });

    it('shows new messages, such as another language’s, without loading the recents again', async () => {
        const dependencies = countedRecents([projectPlan]);
        const homepage = openHomepage('/recents', dependencies);
        await expect.element(sidebar.getByRole('link', { name: 'Trash' })).toBeVisible();
        await expect.element(documentRow('Project plan')).toBeVisible();

        homepage.rerender({
            ...dependencies,
            messages: {
                ...defaultHomepageMessages,
                sidebar: { ...defaultHomepageMessages.sidebar, trash: 'Corbeille' },
            },
        });

        await expect.element(sidebar.getByRole('link', { name: 'Corbeille' })).toBeVisible();
        expect(dependencies.api).toHaveBeenCalledOnce();
    });
});
