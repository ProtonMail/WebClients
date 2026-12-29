import { describe, expect, it } from 'vitest';

import { DropdownButtonsNames, ShareModal } from '../../../modules/testing/pageObjects';
import { createVitestBrowserPageDriver } from '../../../modules/testing/vitestBrowserPageDriver';
import { MemberRole } from '../../../sdk';
import { createDriveWithMembers, openSharingModal } from './SharingModal.setup';

const driver = createVitestBrowserPageDriver();
const shareModal = new ShareModal(driver);

const member = 'member@example.com';

const roleOf = async ({ drive, uid }: ReturnType<typeof createDriveWithMembers>) =>
    (await drive.getSharingInfo(uid))?.members.find(({ inviteeEmail }) => inviteeEmail === member)?.role;

// Browser: the member menu closes with an exit animation, which happy-dom doesn't run, so the row's new role only
// shows here. Removal: SharingModal.integration.test.tsx "members".
describe('Sharing modal member role', () => {
    // State transition: viewer -> editor (e2e direct-share.test.ts "Member access" checks the member can then upload)
    it('changes a viewer to editor', async () => {
        const shared = createDriveWithMembers([{ email: member, permissions: 'read' }]);
        await openSharingModal(driver, shared.drive, shared.uid);
        await shareModal.verifyMemberState(member, DropdownButtonsNames.viewPermission);

        await shareModal.changeUserPermission(member, DropdownButtonsNames.editPermission);

        expect(await roleOf(shared)).toBe(MemberRole.Editor);
    });

    // State transition: editor -> viewer
    it('changes an editor to viewer', async () => {
        const shared = createDriveWithMembers([{ email: member, permissions: 'read_write' }]);
        await openSharingModal(driver, shared.drive, shared.uid);
        await shareModal.verifyMemberState(member, DropdownButtonsNames.editPermission);

        await shareModal.changeUserPermission(member, DropdownButtonsNames.viewPermission);

        expect(await roleOf(shared)).toBe(MemberRole.Viewer);
    });
});
