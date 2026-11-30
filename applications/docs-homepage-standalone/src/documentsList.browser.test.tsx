import type { HomepageDependencies } from 'proton-docs/homepage';
import { page, userEvent } from 'vitest/browser';

import { invitationsDependencies } from './mocks/invitations';
import { type RecentFile, recentsDependencies, uid } from './mocks/recents';
import {
    countedRecents,
    deferred,
    documentRow,
    documentRows,
    documentsTable,
    expectRowsInOrder,
    invitesTable,
    openHomepage,
    reloadButton,
    tabTo,
} from './test/browser';

const projectPlan = { linkId: 'plan', name: 'Project plan', type: 'document' } as const;
const budget = { linkId: 'budget', name: 'Budget', type: 'spreadsheet' } as const;
const teamNotes = { linkId: 'notes', name: 'Team notes', type: 'document', sharedBy: 'alice@example.com' } as const;
const launchChecklist = {
    invitationId: 'launch',
    name: 'Launch checklist',
    type: 'spreadsheet',
    inviterEmail: 'bob@example.com',
} as const;

/** The text of each of the table's rows, its head and section labels included, in order. */
function tableLines() {
    return documentsTable
        .getByRole('row')
        .elements()
        .map((row) => row.textContent ?? '');
}

describe('Documents list', () => {
    it('shows a spreadsheet, a document shared with me and an invitation', async () => {
        openHomepage('/recents', {
            ...recentsDependencies([budget, teamNotes]),
            ...invitationsDependencies([launchChecklist]),
        });

        await expect.element(documentRows.filter({ hasText: 'Budget' })).toBeVisible();
        await expect.element(documentRows.filter({ hasText: 'Team notes' })).toMatchTextContent('Shared with me');
        expect(documentRows.elements()).toHaveLength(2);

        const invites = invitesTable.getByRole('row').filter({ has: page.getByRole('cell') });
        await expect.element(invites).toMatchTextContent('Launch checklist');
        await expect.element(invites).toMatchTextContent('bob@example.com');
    });

    it('focuses the main area from the skip link', async () => {
        openHomepage('/recents', recentsDependencies([projectPlan]));
        await expect.element(documentRow('Project plan')).toBeVisible();

        // The first stop of the page.
        await userEvent.tab();
        const skipLink = page.getByRole('link', { name: 'Skip to main content' });
        await expect.element(skipLink).toHaveFocus();
        await userEvent.keyboard('{Enter}');

        await expect.element(page.getByRole('main')).toHaveFocus();
    });

    describe('Recents', () => {
        // A Friday afternoon. Only `Date` is faked: timers stay real for the user events and the homepage's waits.
        const now = new Date(2026, 10, 27, 15, 0);

        function daysAgo(days: number, hours = 10) {
            const date = new Date(now);
            date.setDate(date.getDate() - days);
            date.setHours(hours, 0, 0, 0);
            return date;
        }

        beforeEach(() => {
            vi.useFakeTimers({ toFake: ['Date'] });
            vi.setSystemTime(now);
        });

        afterEach(() => {
            vi.useRealTimers();
        });

        const files: RecentFile[] = [
            { linkId: 'hour', name: 'An hour ago', type: 'document', lastOpened: daysAgo(0, 14) },
            { linkId: 'morning', name: 'This morning', type: 'document', lastOpened: new Date(2026, 10, 27, 2, 30) },
            { linkId: 'yesterday', name: 'Yesterday’s', type: 'document', lastOpened: daysAgo(1) },
            { linkId: 'week', name: 'This week', type: 'spreadsheet', lastOpened: daysAgo(3) },
            { linkId: 'month', name: 'This month', type: 'document', lastOpened: daysAgo(20) },
            { linkId: 'old', name: 'Long ago', type: 'document', lastOpened: daysAgo(60) },
        ];

        it('groups the recents by when they were last viewed, newest first', async () => {
            openHomepage('/recents', recentsDependencies(files));

            await expectRowsInOrder([
                'An hour ago',
                'This morning',
                'Yesterday’s',
                'This week',
                'This month',
                'Long ago',
            ]);
            // The head names the first section, a row between them each of the others.
            expect(tableLines()).toEqual([
                expect.stringMatching(/^Today/),
                expect.stringMatching(/^An hour ago/),
                expect.stringMatching(/^This morning/),
                'Yesterday',
                expect.stringMatching(/^Yesterday’s/),
                'Previous 7 days',
                expect.stringMatching(/^This week/),
                'Previous 30 days',
                expect.stringMatching(/^This month/),
                'Earlier',
                expect.stringMatching(/^Long ago/),
            ]);
        });

        it('shows when each was viewed: relative today and yesterday, then the weekday, then the date', async () => {
            openHomepage('/recents', recentsDependencies(files));

            await expect.element(documentRow('An hour ago')).toMatchTextContent('1 hour ago');
            // Over 12 hours ago, the time, on a 24-hour clock as `dateFormat` asks.
            await expect.element(documentRow('This morning')).toMatchTextContent('02:30');
            await expect.element(documentRow('Yesterday’s')).toMatchTextContent('Yesterday');
            await expect.element(documentRow('This week')).toMatchTextContent('Tuesday');
            await expect.element(documentRow('This month')).toMatchTextContent('Nov 7');
            await expect.element(documentRow('Long ago')).toMatchTextContent('Sep 28');
        });

        it('shows a document opened a moment ago as just now', async () => {
            openHomepage('/recents', recentsDependencies([{ ...projectPlan, lastOpened: now }]));

            await expect.element(documentRow('Project plan')).toMatchTextContent('Just now');
        });
    });

    describe('Trash', () => {
        it('lists the trash by name, with when each was deleted', async () => {
            openHomepage(
                '/trash',
                recentsDependencies([
                    { linkId: 'zeta', name: 'Zeta', type: 'document', trashed: true },
                    { linkId: 'alpha', name: 'Alpha', type: 'spreadsheet', trashed: true },
                    // Not trashed: only in the recents.
                    projectPlan,
                ])
            );

            await expectRowsInOrder(['Alpha', 'Zeta']);
            await expect.element(documentsTable.getByRole('columnheader', { name: 'Deleted' })).toBeVisible();
            await expect.element(documentsTable.getByRole('columnheader', { name: 'Viewed' })).not.toBeInTheDocument();
            await expect.element(documentsTable).toMatchTextContent(/^Trash/);
        });
    });

    describe('Created by', () => {
        it('names the user “Me”, a contact by their name, and anyone else by their email', async () => {
            const teamNotes: RecentFile = {
                linkId: 'notes',
                name: 'Team notes',
                type: 'document',
                sharedBy: 'alice@example.com',
            };
            const agenda: RecentFile = {
                linkId: 'agenda',
                name: 'Agenda',
                type: 'document',
                sharedBy: 'bob@example.com',
            };
            openHomepage('/recents', {
                ...recentsDependencies([projectPlan, teamNotes, agenda]),
                // The mocks' own files are by author@example.com. Proton's addresses match however they're written.
                addresses: [{ Email: 'Author+docs@Example.com' }],
                contactEmails: [{ Email: 'alice@example.com', Name: 'Alice Liddell' }],
            });

            await expect.element(documentRow('Project plan')).toMatchTextContent('Me');
            await expect.element(documentRow('Project plan')).not.toMatchTextContent('author@example.com');
            await expect.element(documentRow('Team notes')).toMatchTextContent('Alice Liddell');
            await expect.element(documentRow('Agenda')).toMatchTextContent('bob@example.com');
        });

        it('names the author by email while the addresses and contacts load', async () => {
            openHomepage('/recents', {
                ...recentsDependencies([projectPlan]),
                addresses: undefined,
                contactEmails: undefined,
            });

            await expect.element(documentRow('Project plan')).toMatchTextContent('author@example.com');
        });
    });

    describe('Location', () => {
        it('shows My files, the document’s folder or Shared with me', async () => {
            openHomepage(
                '/recents',
                recentsDependencies([
                    projectPlan,
                    { ...budget, path: [{ linkId: 'finance', name: 'finance' }] },
                    { linkId: 'notes', name: 'Team notes', type: 'document', sharedBy: 'alice@example.com' },
                ])
            );

            await expect.element(documentRow('Project plan').getByRole('button', { name: 'My files' })).toBeVisible();
            await expect.element(documentRow('Budget').getByRole('button', { name: 'finance' })).toBeVisible();
            await expect
                .element(documentRow('Team notes').getByRole('button', { name: 'Shared with me' }))
                .toBeVisible();
        });

        it('shows a document’s folder, and its path in the folder’s tooltip', async () => {
            const path = [
                { linkId: 'projects', name: 'projects' },
                { linkId: 'important', name: 'important' },
                { linkId: 'world-takeover', name: 'world takeover' },
            ];
            openHomepage('/recents', recentsDependencies([{ ...projectPlan, path }]));

            // By keyboard: on hover, the tooltip waits a second, and the real mouse in a headed browser can cancel it.
            await tabTo(documentsTable.getByRole('button', { name: 'world takeover' }));

            await expect.element(page.getByRole('tooltip')).toHaveTextContent('projects / important / world takeover');
        });
    });

    describe('Loading', () => {
        // The reload button is disabled while the recents load.
        it('lets the user retry after the recents fail to load', async () => {
            const dependencies = recentsDependencies([projectPlan]);
            let online = false;
            const api = (async (...args: Parameters<HomepageDependencies['api']>) => {
                if (!online) {
                    throw new Error('Network error');
                }
                return dependencies.api(...args);
            }) as HomepageDependencies['api'];
            openHomepage('/recents', { ...dependencies, api });
            await expect.element(page.getByRole('alert')).toHaveTextContent('Failed to load recent documents');

            online = true;
            await expect.element(reloadButton, { timeout: 1000 }).toBeEnabled();
            await userEvent.click(reloadButton);

            await expect.element(documentRow('Project plan')).toBeVisible();
        });

        it('reports a failed load to error tracking', async () => {
            const traceError = vi.fn();
            openHomepage('/recents', {
                ...recentsDependencies([projectPlan]),
                api: (async () => {
                    throw new Error('Network error');
                }) as unknown as HomepageDependencies['api'],
                errorTracking: { traceError, addBreadcrumb: () => {}, isReportable: () => true },
            });

            await expect.element(page.getByRole('alert')).toHaveTextContent('Failed to load recent documents');
            expect(traceError).toHaveBeenCalled();
        });

        it('shows the trash, empty, and an error when the trash fails to load', async () => {
            const dependencies = recentsDependencies([{ ...projectPlan, trashed: true }]);
            vi.spyOn(dependencies.drive, 'iterateTrashedNodes').mockImplementation(async function* () {
                throw new Error('Network error');
            });
            openHomepage('/trash', dependencies);

            await expect
                .element(page.getByRole('alert'))
                .toHaveTextContent('Some trashed documents could not be loaded');
            await expect.element(page.getByText('There are no documents in the trash.')).toBeVisible();
            await expect.element(reloadButton).toBeEnabled();
        });

        it('shows the recents the last load returned when the user switches views quickly', async () => {
            const gate = deferred();
            const dependencies = countedRecents([projectPlan, { ...budget, trashed: true }], gate.promise);
            const homepage = openHomepage('/recents', dependencies);

            // Recents, trash and back before the recents load.
            await vi.waitFor(() => expect(dependencies.api).toHaveBeenCalledOnce());
            homepage.history.push('/trash');
            await expect.element(page.getByText('Budget')).toBeVisible();
            homepage.history.back();
            await vi.waitFor(() => expect(dependencies.api).toHaveBeenCalledTimes(2));
            gate.resolve();

            await expect.element(documentRow('Project plan')).toBeVisible();
            await expect.element(documentRow('Budget')).not.toBeInTheDocument();
            expect(documentRows.elements()).toHaveLength(1);
        });

        it('lists the documents it can load, and tells that some could not be', async () => {
            const dependencies = recentsDependencies([projectPlan, budget]);
            // The Docs API lists a document Drive no longer has.
            const api = dependencies.api;
            dependencies.api = (async (...args: Parameters<typeof api>) => {
                const response = (await api(...args)) as { RecentDocuments: object[] };
                return {
                    ...response,
                    RecentDocuments: [
                        ...response.RecentDocuments,
                        {
                            VolumeID: 'volume',
                            LinkID: 'gone',
                            LastOpenTime: 0,
                            ContextShareID: 'share',
                            AncestorIDs: [],
                        },
                    ],
                };
            }) as typeof api;
            openHomepage('/recents', dependencies);

            await expect.element(page.getByRole('alert')).toHaveTextContent('Some documents could not be loaded');
            await expect.element(documentRow('Project plan')).toBeVisible();
            await expect.element(documentRow('Budget')).toBeVisible();
            expect(documentRows.elements()).toHaveLength(2);
        });

        it('tells when My files can’t load, and still lists the recents', async () => {
            const dependencies = recentsDependencies([projectPlan]);
            vi.spyOn(dependencies.drive, 'getMyFilesRootFolder').mockRejectedValue(new Error('Drive failed'));
            openHomepage('/recents', dependencies);

            await expect.element(page.getByRole('alert')).toHaveTextContent("Failed to load 'My files' folder");
            await expect.element(documentRow('Project plan')).toBeVisible();
        });

        it('shows a name Drive can’t decrypt as undecryptable', async () => {
            const dependencies = recentsDependencies([projectPlan, budget]);
            const node = await dependencies.drive.getNode(uid('plan'));
            Object.assign(node!, { name: { ok: false, error: new Error('Decryption failed') } });
            openHomepage('/recents', dependencies);

            await expect.element(documentRows.filter({ hasText: '⚠️ Undecryptable name' })).toBeVisible();
            await expect.element(documentRow('Budget')).toBeVisible();
        });

        it('keeps the recents when the host renders a new dependencies object with the same fields', async () => {
            const dependencies = countedRecents([projectPlan]);
            const homepage = openHomepage('/recents', dependencies);
            await expect.element(documentRow('Project plan')).toBeVisible();

            for (let render = 0; render < 3; render++) {
                homepage.rerender({ ...dependencies });
            }
            // As the Docs app, which builds `dateFormat` on every render.
            homepage.rerender({ ...dependencies, dateFormat: { localeCode: 'en-US', hourCycle: 'h23' } });

            await expect.element(documentRow('Project plan')).toBeVisible();
            expect(dependencies.api).toHaveBeenCalledOnce();
        });

        it('loads the recents again when the host passes another api, as the dependencies’ comments say', async () => {
            const dependencies = countedRecents([projectPlan]);
            const homepage = openHomepage('/recents', dependencies);
            await expect.element(documentRow('Project plan')).toBeVisible();

            const other = countedRecents([budget]);
            homepage.rerender(other);

            await expect.element(documentRow('Budget')).toBeVisible();
            expect(other.api).toHaveBeenCalledOnce();
        });

        it('asks before the page unloads while the recents load, and no longer once the homepage closes', async () => {
            const gate = deferred();
            const homepage = openHomepage('/recents', countedRecents([projectPlan], gate.promise));
            const unload = () => {
                const event = new Event('beforeunload', { cancelable: true });
                window.dispatchEvent(event);
                return event.defaultPrevented;
            };

            await vi.waitFor(() => expect(unload()).toBe(true));
            gate.resolve();
            await expect.element(documentRow('Project plan')).toBeVisible();
            expect(unload()).toBe(false);

            // Another api loads the recents again.
            const pending = deferred();
            homepage.rerender(countedRecents([projectPlan], pending.promise));
            await vi.waitFor(() => expect(unload()).toBe(true));
            homepage.unmount();
            expect(unload()).toBe(false);
            pending.resolve();
        });
    });
});
