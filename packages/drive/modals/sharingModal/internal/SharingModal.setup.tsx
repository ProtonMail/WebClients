import NotificationsChildren from '@proton/components/containers/notifications/Children';

import {
    type FakeDriveClient,
    type FakeShareMemberConfig,
    type FakeShareUrl,
    createFakeDriveVolume,
} from '../../../modules/testing';
import { type PageDriver, ShareModal, ShareModalSettings } from '../../../modules/testing/pageObjects';
import { renderWithDrive } from '../../../modules/testing/renderWithDrive';
import { useSharingModal } from './SharingModal';

/** A volume with one file shared by public link (`shareUrl`), and that file's UID. */
export const createDrive = async (shareUrl: FakeShareUrl = { permission: 'read' }, name = 'report.pdf') => {
    const { drive, root } = createFakeDriveVolume({ file: { name, share: { shareUrl } } });
    for await (const uid of drive.iterateFolderChildrenNodeUids(root)) {
        return { drive, uid };
    }
    throw new Error('No shared file in My files');
};

/** A volume with one folder shared with `members`, and that folder's UID. */
export const createDriveWithMembers = (members: FakeShareMemberConfig[], name = 'Team') => {
    const { drive } = createFakeDriveVolume({ folder: { name, children: {}, share: { members } } });
    return { drive, uid: 'volume~folder' };
};

/** The public link of `uid` as the fake backend stores it. */
export const savedLink = async (drive: FakeDriveClient, uid: string) => (await drive.getSharingInfo(uid))?.urlAccess;

function SharingModalHost({ drive, nodeUid }: { drive: FakeDriveClient; nodeUid: string }) {
    const { sharingModal, showSharingModal } = useSharingModal();
    return (
        <>
            <button onClick={() => showSharingModal({ nodeUid, drive })}>Open</button>
            {sharingModal}
            <NotificationsChildren />
        </>
    );
}

/** Opens the sharing modal of `nodeUid`. */
export const openSharingModal = async (driver: PageDriver, drive: FakeDriveClient, nodeUid: string) => {
    renderWithDrive(<SharingModalHost drive={drive} nodeUid={nodeUid} />, { drive });
    await driver.root.getByText('Open').click();
};

/** As the e2e `beforeEach` of set-password.test.ts. */
export const openPublicLinkSettings = async (driver: PageDriver, drive: FakeDriveClient, nodeUid: string) => {
    await openSharingModal(driver, drive, nodeUid);
    await new ShareModal(driver).openPublicLinkSettings();
    await new ShareModalSettings(driver).verifySubmitButtonState({ enabled: false });
};
