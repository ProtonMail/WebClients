import { page, userEvent } from 'vitest/browser';

import { recentsDependencies } from './mocks/recents';
import { activator, documentRow, openHomepage, pickAction } from './test/browser';

const projectPlan = { linkId: 'plan', name: 'Project plan', type: 'document' } as const;
const budget = { linkId: 'budget', name: 'Budget', type: 'spreadsheet' } as const;

/** Opens the recents with bulk actions on, where a click selects a row instead of opening it. */
function openWithBulkActions() {
    openHomepage('/recents', {
        ...recentsDependencies([projectPlan, budget]),
        featureFlags: { bulkTrash: true, bulkMove: true },
    });
}

describe('Opening', () => {
    it('opens a document in the Docs editor when its name is clicked', async () => {
        const open = vi.spyOn(window, 'open').mockReturnValue(null);
        const getAppHref = vi.fn((path: string) => `https://docs.example${path}`);
        const reportTelemetry = vi.fn();
        openHomepage('/recents', { ...recentsDependencies([projectPlan]), getAppHref, reportTelemetry });

        await userEvent.click(documentRow('Project plan').getByText('Project plan'));

        const path = '/doc?mode=open&volumeId=volume&linkId=plan';
        expect(getAppHref).toHaveBeenCalledWith(path, 'proton-docs');
        expect(open).toHaveBeenCalledExactlyOnceWith(`https://docs.example${path}`);
        expect(reportTelemetry).toHaveBeenCalledWith('document.opened');
    });

    it('opens a spreadsheet in the Sheets editor, after a document in the Docs editor', async () => {
        const open = vi.spyOn(window, 'open').mockReturnValue(null);
        openHomepage('/recents', {
            ...recentsDependencies([projectPlan, budget]),
            getAppHref: (path, app) => `https://${app}.example${path}`,
        });

        await userEvent.click(documentRow('Project plan').getByText('Project plan'));
        await userEvent.click(documentRow('Budget').getByText('Budget'));

        expect(open.mock.calls).toEqual([
            ['https://proton-docs.example/doc?mode=open&volumeId=volume&linkId=plan'],
            ['https://proton-docs.example/sheet?mode=open&volumeId=volume&linkId=budget'],
        ]);
    });

    it('opens a document on a double click, with bulk actions on', async () => {
        const open = vi.spyOn(window, 'open').mockReturnValue(null);
        openWithBulkActions();

        await userEvent.dblClick(activator('Budget'));

        expect(open).toHaveBeenCalledExactlyOnceWith('/sheet?mode=open&volumeId=volume&linkId=budget');
    });

    it('opens a document on Enter, with bulk actions on', async () => {
        const open = vi.spyOn(window, 'open').mockReturnValue(null);
        openWithBulkActions();
        await userEvent.click(activator('Project plan'));
        await expect.element(activator('Project plan')).toHaveFocus();

        await userEvent.keyboard('{Enter}');

        expect(open).toHaveBeenCalledExactlyOnceWith('/doc?mode=open&volumeId=volume&linkId=plan');
    });

    it('opens a document from its menu', async () => {
        const open = vi.spyOn(window, 'open').mockReturnValue(null);
        openHomepage('/recents', recentsDependencies([projectPlan]));

        await pickAction('Project plan', 'Open');

        expect(open).toHaveBeenCalledExactlyOnceWith('/doc?mode=open&volumeId=volume&linkId=plan');
        await expect.element(page.getByRole('menu')).not.toBeInTheDocument();
    });

    it('opens a document in the trash, and reports it as opened in the trash', async () => {
        const open = vi.spyOn(window, 'open').mockReturnValue(null);
        const reportTelemetry = vi.fn();
        openHomepage('/trash', { ...recentsDependencies([{ ...projectPlan, trashed: true }]), reportTelemetry });

        await userEvent.click(documentRow('Project plan').getByText('Project plan'));

        expect(open).toHaveBeenCalledExactlyOnceWith('/doc?mode=open&volumeId=volume&linkId=plan');
        expect(reportTelemetry).toHaveBeenCalledExactlyOnceWith('document.opened_in_trash');
    });

    it('opens a document’s folder from its location, and reports it', async () => {
        const open = vi.spyOn(window, 'open').mockReturnValue(null);
        const reportTelemetry = vi.fn();
        const folder = { linkId: 'projects', name: 'projects' };
        openHomepage('/recents', {
            ...recentsDependencies([{ ...projectPlan, shareId: 'share', path: [folder] }]),
            reportTelemetry,
        });

        await userEvent.click(documentRow('Project plan').getByRole('button', { name: 'projects' }));

        expect(open).toHaveBeenCalledExactlyOnceWith('/share/folder/projects');
        expect(reportTelemetry).toHaveBeenCalledWith('document.source.opened');
    });

    it('opens Drive’s trash from a trashed document’s location, without opening the document', async () => {
        const open = vi.spyOn(window, 'open').mockReturnValue(null);
        openHomepage('/trash', {
            ...recentsDependencies([{ ...projectPlan, trashed: true }]),
            getAppHref: (path, app) => `https://${app}.example${path}`,
        });

        await userEvent.click(documentRow('Project plan').getByRole('button', { name: 'Trash' }));

        expect(open).toHaveBeenCalledExactlyOnceWith('https://proton-drive.example/trash');
    });
});
