import { beforeAll, describe, expect } from 'vitest';

import type { FakeSharedWithMeItem } from '@proton/drive/modules/testing';
import { ContextMenuButtons, Section, ToolbarButtons } from '@proton/drive/modules/testing/pageObjects';

import { driveTest as test } from '../../utils/tests/driveTest';
import { useSharedWithMeStore } from './useSharedWithMe.store';

// Same data as tests/drive/features/share/direct/leave-share.test.ts and report-abuse.test.ts: another user shares
// this file with the test user, who can edit it.
const shared = { name: 'shared.txt', mime: 'text/plain', permissions: 'read_write' } satisfies FakeSharedWithMeItem;
const folder = { name: 'Shared folder', children: {}, permissions: 'read_write' } satisfies FakeSharedWithMeItem;

// Same data as the decline test of tests/drive/features/share/direct/direct-share.test.ts: an invitation to
// RemoteFiles.scenario6.readOnlyFileTxt, not accepted yet.
const readOnlyFileTxt = {
    name: 'ReadOnlyFile.txt',
    mime: 'text/plain',
    permissions: 'read_write',
    invitation: true,
} satisfies FakeSharedWithMeItem;

// As the e2e `SubmitReportModalTexts.headerText`.
const submitReportHeader = 'Submit report';

describe('Shared with me', () => {
    describe('Leave a share', () => {
        test.scoped({ url: '/shared-with-me', sharedWithMe: { shared, folder } });

        // Same check as e2e leave-share.test.ts "Leave a file share through toolbar".
        test('leaves a file share from the toolbar', async ({ drive, sharedWithMePage }) => {
            await sharedWithMePage.leaveShare(shared.name);
            // Left for good, not only removed from the list.
            expect(await Array.fromAsync(drive.iterateSharedWithMeNodeUids())).toEqual(['other~folder']);
        });

        // Same check as e2e leave-share.test.ts "Leave a file share through context menu".
        test('leaves a file share from the context menu', async ({ drive, sharedWithMePage }) => {
            await sharedWithMePage.leaveShare(shared.name, Section.context);
            expect(await Array.fromAsync(drive.iterateSharedWithMeNodeUids())).toEqual(['other~folder']);
        });

        // Same check as e2e leave-share.test.ts "Leave a folder share through toolbar", using a folder here.
        test('leaves a share from the toolbar', async ({ drive, sharedWithMePage }) => {
            await sharedWithMePage.leaveShare(folder.name);
            expect(await Array.fromAsync(drive.iterateSharedWithMeNodeUids())).toEqual(['other~shared']);
        });
    });

    describe('Report abuse on direct share', () => {
        test.scoped({
            url: '/shared-with-me',
            sharedWithMe: { shared },
            featureFlags: ['DriveWebReportAbuseDirectShare'],
        });

        // Same check as e2e report-abuse.test.ts "User can open report abuse modal from toolbar".
        test('opens the report abuse modal from the toolbar', async ({
            sharedWithMePage,
            fileBrowser,
            submitReportModal,
        }) => {
            await fileBrowser.selectItems(shared.name);
            await sharedWithMePage.toolbar.click(ToolbarButtons.reportAbuse);

            await submitReportModal.waitForOpened();
            await submitReportModal.verifyHeaderText(submitReportHeader);
        });

        // Same check as e2e report-abuse.test.ts "User can open report abuse modal from context menu".
        test('opens the report abuse modal from the context menu', async ({
            fileBrowser,
            submitReportModal,
            contextMenu,
        }) => {
            await fileBrowser.openContextMenu(shared.name);
            await contextMenu.click(ContextMenuButtons.reportAbuse);

            await submitReportModal.waitForOpened();
            await submitReportModal.verifyHeaderText(submitReportHeader);
        });
    });

    describe('Invitation', () => {
        test.scoped({ url: '/shared-with-me', sharedWithMe: { readOnlyFileTxt } });

        // Same check as e2e direct-share.test.ts "User should be able to decline invite through shared with me section".
        test('declines an invitation', async ({ drive, sharedWithMePage, fileBrowser }) => {
            await sharedWithMePage.declineInvite(readOnlyFileTxt.name);

            await fileBrowser.verifyItemsNotExist(readOnlyFileTxt.name);
            expect(await Array.fromAsync(drive.iterateInvitations())).toEqual([]);
        });
    });
});

describe('Large listing', () => {
    const items = Object.fromEntries(
        Array.from({ length: 100 }, (_, index) => ['file' + index, { ...shared, name: 'file' + index + '.txt' }])
    );
    test.scoped({ url: '/shared-with-me', sharedWithMe: items });

    let writes = 0;
    beforeAll(() =>
        useSharedWithMeStore.subscribe((state, previous) => {
            if (state.sharedWithMeItems.size > previous.sharedWithMeItems.size) {
                writes++;
            }
        })
    );

    test('loads every file in a large listing', async () => {
        await expect.poll(() => useSharedWithMeStore.getState().sharedWithMeItems.size).toBe(100);
        expect(writes).toBeLessThan(100);
    });
});
