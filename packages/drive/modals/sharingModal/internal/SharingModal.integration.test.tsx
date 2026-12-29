import { useEffect } from 'react';

import { MemberRole, type NodeEntity, NodeType } from '@protontech/drive-sdk/dist/interface/nodes';
import type { ShareResult } from '@protontech/drive-sdk/dist/interface/sharing';
import { screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';

import { buildAddress } from '@proton/account/testing/buildAddress';
import { getModelState } from '@proton/account/testing/getModelState';
import { renderWithProviders } from '@proton/components/testing/renderWithProviders';

import { createHappyDomPageDriver } from '../../../modules/testing/happyDomPageDriver';
import { DropdownButtonsNames, NotificationsText, ShareModal } from '../../../modules/testing/pageObjects';
import { useSharingModal } from './SharingModal';
import { createDrive, createDriveWithMembers, openSharingModal } from './SharingModal.setup';
import type { SharingModalInnerProps } from './useSharingModalState';

const DRIVE_BASE = {
    getNode: vi.fn(),
    getSharingInfo: vi.fn(),
    shareNode: vi.fn(),
    unshareNode: vi.fn(),
    resendInvitation: vi.fn(),
    convertNonProtonInvitation: vi.fn(),
};

const commonNodeProperties = {
    keyAuthor: { ok: true, value: null },
    nameAuthor: { ok: true, value: null },
    ownedBy: {},
    type: NodeType.Folder,
    isShared: true,
    isSharedByUrl: true,
    creationTime: new Date(),
    modificationTime: new Date(),
    treeEventScopeId: '',
};

function SharingModalTestBed({ nodeUid, drive }: SharingModalInnerProps) {
    const { sharingModal, showSharingModal } = useSharingModal();
    useEffect(() => {
        showSharingModal({ nodeUid, drive });
    }, [drive, nodeUid, showSharingModal]);

    return <>{sharingModal}</>;
}

const driver = createHappyDomPageDriver();
const shareModal = new ShareModal(driver);

describe('SharingModal', () => {
    it('should show public link section to owners', async () => {
        const parentNode = {
            ...commonNodeProperties,
            uid: 'qwe~123',
            name: { ok: true, value: 'root' }, // a.k.a. "My files"
            directRole: MemberRole.Admin,
            isSharedByUrl: false,
        } as NodeEntity;
        const viewedNode = {
            ...commonNodeProperties,
            uid: 'qwe~456',
            parentUid: parentNode.uid,
            name: { ok: true, value: 'whatever - child' },
            directRole: MemberRole.Admin,
        } as NodeEntity;

        const drive = {
            ...DRIVE_BASE,
            getNode: (uid: string): Promise<NodeEntity> =>
                Promise.resolve(uid === parentNode.uid ? parentNode : viewedNode),
            // parentNode has no membership → isShareInMyFiles returns true → isResharing=false → public link visible
            getNodeHierarchy: (): Promise<NodeEntity[]> => Promise.resolve([parentNode]),
        };

        renderWithProviders(<SharingModalTestBed nodeUid={viewedNode.uid} drive={drive} />);

        await waitFor(() => {
            const publicSharing = screen.getByTestId('share-modal-shareWithAnyoneSection');
            expect(publicSharing).toBeInTheDocument();
        });
    });

    it('should show public link section for a file without media type', async () => {
        const parentNode = {
            ...commonNodeProperties,
            uid: 'qwe~123',
            name: { ok: true, value: 'root' },
            directRole: MemberRole.Admin,
            isSharedByUrl: false,
        } as NodeEntity;
        // Files uploaded by some macOS client versions have an empty media type, which the SDK exposes as undefined
        const viewedNode = {
            ...commonNodeProperties,
            uid: 'qwe~456',
            parentUid: parentNode.uid,
            type: NodeType.File,
            mediaType: undefined,
            isShared: false,
            isSharedByUrl: false,
            name: { ok: true, value: 'file-without-media-type' },
            directRole: MemberRole.Admin,
        } as NodeEntity;

        const drive = {
            ...DRIVE_BASE,
            getNode: (uid: string): Promise<NodeEntity> =>
                Promise.resolve(uid === parentNode.uid ? parentNode : viewedNode),
            getNodeHierarchy: (): Promise<NodeEntity[]> => Promise.resolve([parentNode]),
        };

        renderWithProviders(<SharingModalTestBed nodeUid={viewedNode.uid} drive={drive} />);

        await waitFor(() => {
            const publicSharing = screen.getByTestId('share-modal-shareWithAnyoneSection');
            expect(publicSharing).toBeInTheDocument();
        });
    });

    it('should show loading placeholder while data is being fetched', async () => {
        let resolveNode!: (value: NodeEntity) => void;
        const nodePromise = new Promise<NodeEntity>((resolve) => {
            resolveNode = resolve;
        });

        const drive = {
            ...DRIVE_BASE,
            getNode: () => nodePromise,
        };

        renderWithProviders(<SharingModalTestBed nodeUid="qwe~456" drive={drive} />);

        expect(await screen.findAllByText('Loading')).toHaveLength(3);

        // Unblock loading so the test can clean up
        resolveNode({ ...commonNodeProperties, uid: 'qwe~456', name: { ok: true, value: 'test' } } as NodeEntity);
    });

    it('should hide public link section from admins', async () => {
        const parentNode = {
            ...commonNodeProperties,
            uid: 'qwe~123',
            name: { ok: true, value: 'whatever - parent' },
            directRole: MemberRole.Admin,
            membership: {
                role: MemberRole.Admin,
                inviteTime: new Date(),
                sharedBy: { ok: true, value: null },
            },
        } as NodeEntity;
        const viewedNode = {
            ...commonNodeProperties,
            uid: 'qwe~456',
            parentUid: parentNode.uid,
            name: { ok: true, value: 'whatever - child' },
            directRole: MemberRole.Inherited,
        } as NodeEntity;

        const drive = {
            ...DRIVE_BASE,
            getNode: (uid: string): Promise<NodeEntity> =>
                Promise.resolve(uid === parentNode.uid ? parentNode : viewedNode),
        };

        renderWithProviders(<SharingModalTestBed nodeUid={viewedNode.uid} drive={drive} />);

        await waitFor(() => {
            expect(screen.getByText(`Share "${(viewedNode.name as any).value}"`)).toBeInTheDocument();
        });

        const publicSharing = screen.queryByTestId('share-modal-shareWithAnyoneSection');
        expect(publicSharing).not.toBeInTheDocument();
    });

    it('should allow owners to decide if editors are admins', async () => {
        const parentNode = {
            ...commonNodeProperties,
            uid: 'qwe~123',
            name: { ok: true, value: 'root' },
            directRole: MemberRole.Admin,
            isSharedByUrl: false,
        } as NodeEntity;
        const viewedNode = {
            ...commonNodeProperties,
            uid: 'qwe~456',
            parentUid: parentNode.uid,
            name: { ok: true, value: 'whatever - child' },
            directRole: MemberRole.Admin,
        } as NodeEntity;

        const shareNode = vi.fn().mockResolvedValue({
            protonInvitations: [],
            nonProtonInvitations: [],
            members: [],
            editorsCanShare: false,
        });
        const drive = {
            ...DRIVE_BASE,
            getNode: (uid: string): Promise<NodeEntity> =>
                Promise.resolve(uid === parentNode.uid ? parentNode : viewedNode),
            getSharingInfo: (): Promise<ShareResult> =>
                Promise.resolve({
                    protonInvitations: [],
                    nonProtonInvitations: [],
                    members: [
                        {
                            uid: '',
                            invitationTime: new Date(),
                            role: MemberRole.Admin,
                            addedByEmail: { ok: true, value: '' },
                            inviteeEmail: '',
                        },
                    ],
                    editorsCanShare: true,
                }),
            shareNode,
        };

        renderWithProviders(<SharingModalTestBed nodeUid={viewedNode.uid} drive={drive} />);

        await waitFor(() => screen.getByText(`Share "${(viewedNode.name as any).value}"`));
        expect(screen.getByText('Sharing is end-to-end encrypted')).toBeInTheDocument();
        await openSharingSettings((viewedNode.name as any).value);
        screen.getByText(/Allow editors to change permissions and share\./);
        expect(screen.getByText('Learn more')).toHaveAttribute(
            'href',
            'https://proton.me/support/drive-manage-access-shared-files'
        );
        const toggle = screen.getByLabelText('Allow editors to change permissions and share');
        expect(toggle).toBeChecked();

        await userEvent.click(toggle);

        expect(shareNode).toHaveBeenCalledWith(viewedNode.uid, { editorsCanShare: false });

        await waitFor(() => {
            expect(toggle).not.toBeChecked();
            expect(toggle).toHaveAttribute('aria-busy', 'false');
        });
    });

    it('should allow owners to stop sharing', async () => {
        const parentNode = {
            ...commonNodeProperties,
            uid: 'qwe~123',
            name: { ok: true, value: 'root' },
            directRole: MemberRole.Admin,
            isSharedByUrl: false,
        } as NodeEntity;
        const viewedNode = {
            ...commonNodeProperties,
            uid: 'qwe~456',
            parentUid: parentNode.uid,
            name: { ok: true, value: 'whatever - child' },
            directRole: MemberRole.Admin,
        } as NodeEntity;

        const unshareNode = vi.fn();
        const drive = {
            ...DRIVE_BASE,
            getNode: (uid: string): Promise<NodeEntity> =>
                Promise.resolve(uid === parentNode.uid ? parentNode : viewedNode),
            getSharingInfo: (): Promise<ShareResult> =>
                Promise.resolve({
                    protonInvitations: [],
                    nonProtonInvitations: [],
                    members: [
                        {
                            uid: '',
                            invitationTime: new Date(),
                            role: MemberRole.Admin,
                            addedByEmail: { ok: true, value: '' },
                            inviteeEmail: '',
                        },
                    ],
                    editorsCanShare: true,
                }),
            unshareNode,
        };

        renderWithProviders(<SharingModalTestBed nodeUid={viewedNode.uid} drive={drive} />);

        await waitFor(() => screen.getByText(`Share "${(viewedNode.name as any).value}"`));
        await openSharingSettings((viewedNode.name as any).value);
        const stopSharingButton = screen.getByRole('button', { name: 'Stop sharing', hidden: true });
        await userEvent.click(stopSharingButton);
        // Confirmation modal opens
        const confirmDialog = (await screen.findByText('Stop sharing?')).closest('dialog');
        if (!confirmDialog) {
            throw new Error('Stop sharing confirmation dialog not found');
        }
        await userEvent.click(within(confirmDialog).getByRole('button', { name: 'Stop sharing', hidden: true }));
        expect(unshareNode).toHaveBeenCalledWith(viewedNode.uid);
    });

    it('should hide settings from non-owners', async () => {
        const viewedNode = {
            ...commonNodeProperties,
            uid: 'qwe~999',
            name: { ok: true, value: 'tortilla de patatas' },
            directRole: MemberRole.Admin,
        } as NodeEntity;

        const drive = {
            ...DRIVE_BASE,
            getNode: (): Promise<NodeEntity> => Promise.resolve(viewedNode),
            getSharingInfo: (): Promise<ShareResult> =>
                Promise.resolve({
                    protonInvitations: [],
                    nonProtonInvitations: [],
                    members: [
                        {
                            uid: '',
                            invitationTime: new Date(),
                            role: MemberRole.Admin,
                            addedByEmail: { ok: true, value: '' },
                            inviteeEmail: '',
                        },
                    ],
                    editorsCanShare: true,
                }),
        };

        renderWithProviders(<SharingModalTestBed nodeUid={viewedNode.uid} drive={drive} />);

        await waitFor(() => screen.getByText(`Share "${(viewedNode.name as any).value}"`));
        expect(screen.queryByTestId('share-modal-settings')).not.toBeInTheDocument();
    });

    it('should hide settings when nothing is shared yet', async () => {
        const parentNode = {
            ...commonNodeProperties,
            uid: 'qwe~123',
            name: { ok: true, value: 'root' },
            directRole: MemberRole.Admin,
            isSharedByUrl: false,
        } as NodeEntity;
        const viewedNode = {
            ...commonNodeProperties,
            uid: 'qwe~456',
            parentUid: parentNode.uid,
            name: { ok: true, value: 'unshared file' },
            directRole: MemberRole.Admin,
            isShared: false,
            isSharedByUrl: false,
        } as NodeEntity;

        const drive = {
            ...DRIVE_BASE,
            getNode: (uid: string): Promise<NodeEntity> =>
                Promise.resolve(uid === parentNode.uid ? parentNode : viewedNode),
            getSharingInfo: (): Promise<ShareResult> =>
                Promise.resolve({
                    protonInvitations: [],
                    nonProtonInvitations: [],
                    members: [],
                    editorsCanShare: false,
                }),
        };

        renderWithProviders(<SharingModalTestBed nodeUid={viewedNode.uid} drive={drive} />);

        await waitFor(() => screen.getByText(`Share "${(viewedNode.name as any).value}"`));
        expect(screen.queryByTestId('share-modal-settings')).not.toBeInTheDocument();
    });

    it('should show settings when shared and user can change permissions', async () => {
        const parentNode = {
            ...commonNodeProperties,
            uid: 'qwe~123',
            name: { ok: true, value: 'root' },
            directRole: MemberRole.Admin,
            isSharedByUrl: false,
        } as NodeEntity;
        const viewedNode = {
            ...commonNodeProperties,
            uid: 'qwe~456',
            parentUid: parentNode.uid,
            name: { ok: true, value: 'shared file' },
            directRole: MemberRole.Admin,
        } as NodeEntity;

        const drive = {
            ...DRIVE_BASE,
            getNode: (uid: string): Promise<NodeEntity> =>
                Promise.resolve(uid === parentNode.uid ? parentNode : viewedNode),
            getSharingInfo: (): Promise<ShareResult> =>
                Promise.resolve({
                    protonInvitations: [],
                    nonProtonInvitations: [],
                    members: [
                        {
                            uid: '',
                            invitationTime: new Date(),
                            role: MemberRole.Admin,
                            addedByEmail: { ok: true, value: '' },
                            inviteeEmail: '',
                        },
                    ],
                    editorsCanShare: true,
                }),
        };

        renderWithProviders(<SharingModalTestBed nodeUid={viewedNode.uid} drive={drive} />);

        await waitFor(() => screen.getByText(`Share "${(viewedNode.name as any).value}"`));
        expect(await screen.findByTestId('share-modal-settings')).toBeInTheDocument();
    });

    it('should warn user of degrading if user does not have admin on parent', async () => {
        const currentUserEmail = 'me@myself.com';
        const parentNode = {
            ...commonNodeProperties,
            name: { ok: true, value: 'pare' },
            uid: 'qwe~123',
            directRole: MemberRole.Viewer,
            membership: {
                role: MemberRole.Viewer,
                inviteTime: new Date(),
                sharedBy: { ok: true, value: null },
            },
        } as NodeEntity;
        const viewedNode = {
            ...commonNodeProperties,
            name: { ok: true, value: 'filla' },
            uid: 'qwe~456',
            parentUid: parentNode.uid,
            directRole: MemberRole.Admin,
            membership: {
                role: MemberRole.Admin,
                inviteTime: new Date(),
                sharedBy: { ok: true, value: null },
            },
        } as NodeEntity;

        const shareNode = vi.fn();
        const drive = {
            ...DRIVE_BASE,
            getNode: (uid: string): Promise<NodeEntity> =>
                Promise.resolve(uid === parentNode.uid ? parentNode : viewedNode),
            getSharingInfo: (): Promise<ShareResult> =>
                Promise.resolve({
                    protonInvitations: [],
                    nonProtonInvitations: [],
                    members: [
                        {
                            uid: 'member~1',
                            invitationTime: new Date(),
                            role: MemberRole.Admin,
                            addedByEmail: { ok: true, value: '' },
                            inviteeEmail: currentUserEmail,
                        },
                    ],
                    editorsCanShare: true,
                }),
            shareNode,
        };

        renderWithProviders(<SharingModalTestBed nodeUid={viewedNode.uid} drive={drive} />, {
            preloadedState: {
                addresses: getModelState([buildAddress({ Email: currentUserEmail })]),
            },
        });

        await waitFor(() => screen.getByText(`Share "${(viewedNode.name as any).value}"`));
        const memberRow = await screen.findByTestId('share-members');
        await userEvent.click(within(memberRow).getByText('can edit'));
        await userEvent.click(screen.getByText('Viewer'));
        await waitFor(() => screen.getByText(`Change access to viewer?`));
        await userEvent.click(screen.getByText('Change my access'));

        expect(shareNode).toHaveBeenCalledWith(viewedNode.uid, {
            users: [{ email: currentUserEmail, role: MemberRole.Viewer }],
        });
        await waitFor(() => {
            const header = screen.getByText(`Share "${(viewedNode.name as any).value}"`);
            // Animation starts - modal is closing; jsdom doesn't run CSS animations, so onAnimationEnd never fires
            expect(header.closest('.modal-two--out')).not.toBeNull();
        });
    });

    it('should show the owner and the current user on the list of users', async () => {
        const ownerEmail = 'owner@example.com';
        const ownerDisplayName = 'Owner Name';
        const currentUserEmail = 'me@myself.com';
        const currentUserDisplayName = 'Current User';

        const viewedNode = {
            ...commonNodeProperties,
            uid: 'qwe~456',
            name: { ok: true, value: 'shared file' },
            directRole: MemberRole.Viewer,
            ownedBy: { email: ownerEmail },
            membership: {
                role: MemberRole.Viewer,
                inviteTime: new Date(),
                sharedBy: { ok: true, value: null },
            },
        } as NodeEntity;

        const drive = {
            ...DRIVE_BASE,
            getNode: (): Promise<NodeEntity> => Promise.resolve(viewedNode),
            getSharingInfo: (): Promise<ShareResult> =>
                Promise.resolve({
                    protonInvitations: [],
                    nonProtonInvitations: [],
                    members: [
                        {
                            uid: 'member~1',
                            invitationTime: new Date(),
                            role: MemberRole.Viewer,
                            addedByEmail: { ok: true, value: ownerEmail },
                            inviteeEmail: currentUserEmail,
                        },
                    ],
                    editorsCanShare: false,
                }),
        };

        renderWithProviders(<SharingModalTestBed nodeUid={viewedNode.uid} drive={drive} />, {
            preloadedState: {
                addresses: getModelState([buildAddress({ Email: currentUserEmail })]),
                contactEmails: getModelState([
                    makeContact(ownerEmail, ownerDisplayName),
                    makeContact(currentUserEmail, currentUserDisplayName),
                ]),
            },
        });

        await waitFor(() => screen.getByText(`Share "${(viewedNode.name as any).value}"`));

        const ownerRow = await screen.findByTestId('share-owner');
        expect(within(ownerRow).getByText(ownerDisplayName)).toBeInTheDocument();
        expect(within(ownerRow).getByText(ownerEmail)).toBeInTheDocument();

        const memberRow = await screen.findByTestId('share-members');
        expect(within(memberRow).getByText(currentUserDisplayName)).toBeInTheDocument();
        expect(within(memberRow).getByText(currentUserEmail)).toBeInTheDocument();
    });

    it('should not warn user of degrading when user is an admin on parent', async () => {
        const currentUserEmail = 'me@myself.com';
        const parentNode = {
            ...commonNodeProperties,
            name: { ok: true, value: 'pare' },
            uid: 'qwe~123',
            directRole: MemberRole.Admin,
            membership: {
                role: MemberRole.Admin,
                inviteTime: new Date(),
                sharedBy: { ok: true, value: null },
            },
        } as NodeEntity;
        const viewedNode = {
            ...commonNodeProperties,
            name: { ok: true, value: 'filla' },
            uid: 'qwe~456',
            parentUid: parentNode.uid,
            directRole: MemberRole.Admin,
            membership: {
                role: MemberRole.Admin,
                inviteTime: new Date(),
                sharedBy: { ok: true, value: null },
            },
        } as NodeEntity;

        const shareNode = vi.fn();
        const drive = {
            ...DRIVE_BASE,
            getNode: (uid: string): Promise<NodeEntity> =>
                Promise.resolve(uid === parentNode.uid ? parentNode : viewedNode),
            getSharingInfo: (): Promise<ShareResult> =>
                Promise.resolve({
                    protonInvitations: [],
                    nonProtonInvitations: [],
                    members: [
                        {
                            uid: 'member~1',
                            invitationTime: new Date(),
                            role: MemberRole.Admin,
                            addedByEmail: { ok: true, value: '' },
                            inviteeEmail: currentUserEmail,
                        },
                    ],
                    editorsCanShare: true,
                }),
            shareNode,
        };

        renderWithProviders(<SharingModalTestBed nodeUid={viewedNode.uid} drive={drive} />, {
            preloadedState: {
                addresses: getModelState([buildAddress({ Email: currentUserEmail })]),
            },
        });

        await waitFor(() => screen.getByText(`Share "${(viewedNode.name as any).value}"`));
        const memberRow = await screen.findByTestId('share-members');
        await userEvent.click(within(memberRow).getByText('can edit'));
        await userEvent.click(screen.getByText('Viewer'));
        await waitFor(() => expect(screen.queryByText(`Change access to viewer?`)).not.toBeInTheDocument());

        expect(shareNode).toHaveBeenCalledWith(viewedNode.uid, {
            users: [{ email: currentUserEmail, role: MemberRole.Viewer }],
        });
        const header = screen.getByText(`Share "${(viewedNode.name as any).value}"`);
        expect(header.closest('.modal-two--out')).toBeNull();
    });

    it('should confirm before removing the current user and call unshareNode on confirmation', async () => {
        const currentUserEmail = 'me@myself.com';
        const viewedNode = {
            ...commonNodeProperties,
            uid: 'qwe~456',
            name: { ok: true, value: 'shared file' },
            directRole: MemberRole.Viewer,
            ownedBy: { email: 'owner@example.com' },
            membership: {
                role: MemberRole.Viewer,
                inviteTime: new Date(),
                sharedBy: { ok: true, value: null },
            },
        } as NodeEntity;

        const unshareNode = vi.fn().mockResolvedValue(undefined);
        const drive = {
            ...DRIVE_BASE,
            getNode: (): Promise<NodeEntity> => Promise.resolve(viewedNode),
            getSharingInfo: (): Promise<ShareResult> =>
                Promise.resolve({
                    protonInvitations: [],
                    nonProtonInvitations: [],
                    members: [
                        {
                            uid: 'member~1',
                            invitationTime: new Date(),
                            role: MemberRole.Viewer,
                            addedByEmail: { ok: true, value: '' },
                            inviteeEmail: currentUserEmail,
                        },
                    ],
                    editorsCanShare: true,
                }),
            unshareNode,
        };

        renderWithProviders(<SharingModalTestBed nodeUid={viewedNode.uid} drive={drive} />, {
            preloadedState: {
                addresses: getModelState([buildAddress({ Email: currentUserEmail })]),
            },
        });

        await waitFor(() => screen.getByText(`Share "${(viewedNode.name as any).value}"`));
        const memberRow = await screen.findByTestId('share-members');
        await userEvent.click(within(memberRow).getByText('can view'));
        await userEvent.click(screen.getByText('Remove access'));

        const confirmDialog = (await screen.findByText('Remove your access?')).closest('dialog');
        if (!confirmDialog) {
            throw new Error('Remove access confirmation dialog not found');
        }
        await userEvent.click(within(confirmDialog).getByRole('button', { name: 'Remove my access', hidden: true }));

        expect(unshareNode).toHaveBeenCalledWith(viewedNode.uid, { users: [currentUserEmail] });
    });

    it('should not show confirmation when removing myself if I still have access via the parent', async () => {
        const currentUserEmail = 'me@myself.com';
        const parentNode = {
            ...commonNodeProperties,
            uid: 'qwe~123',
            name: { ok: true, value: 'pare' },
            directRole: MemberRole.Viewer,
            membership: {
                role: MemberRole.Viewer,
                inviteTime: new Date(),
                sharedBy: { ok: true, value: null },
            },
        } as NodeEntity;
        const viewedNode = {
            ...commonNodeProperties,
            uid: 'qwe~456',
            parentUid: parentNode.uid,
            name: { ok: true, value: 'shared file' },
            directRole: MemberRole.Viewer,
            membership: {
                role: MemberRole.Viewer,
                inviteTime: new Date(),
                sharedBy: { ok: true, value: null },
            },
        } as NodeEntity;

        const unshareNode = vi.fn().mockResolvedValue(undefined);
        const drive = {
            ...DRIVE_BASE,
            getNode: (uid: string): Promise<NodeEntity> =>
                Promise.resolve(uid === parentNode.uid ? parentNode : viewedNode),
            getSharingInfo: (): Promise<ShareResult> =>
                Promise.resolve({
                    protonInvitations: [],
                    nonProtonInvitations: [],
                    members: [
                        {
                            uid: 'member~1',
                            invitationTime: new Date(),
                            role: MemberRole.Viewer,
                            addedByEmail: { ok: true, value: '' },
                            inviteeEmail: currentUserEmail,
                        },
                    ],
                    editorsCanShare: true,
                }),
            unshareNode,
        };

        renderWithProviders(<SharingModalTestBed nodeUid={viewedNode.uid} drive={drive} />, {
            preloadedState: {
                addresses: getModelState([buildAddress({ Email: currentUserEmail })]),
            },
        });

        await waitFor(() => screen.getByText(`Share "${(viewedNode.name as any).value}"`));
        const memberRow = await screen.findByTestId('share-members');
        await userEvent.click(within(memberRow).getByText('can view'));
        await userEvent.click(screen.getByText('Remove access'));

        expect(screen.queryByText('Remove your access?')).not.toBeInTheDocument();
        await waitFor(() => {
            expect(unshareNode).toHaveBeenCalledWith(viewedNode.uid, { users: [currentUserEmail] });
        });
    });

    // Same check as e2e share-via-link.test.ts "Button feedback after copying the link".
    it('copies the link, and says so on the button', async () => {
        // The clipboard is the browser's: only what the app writes to it is checked.
        const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
        onTestFinished(() => writeText.mockRestore());
        const { drive, uid } = await createDrive({ permission: 'read' }, 'text.txt');
        await openSharingModal(driver, drive, uid);

        await shareModal.toggleShareWithAnyone();
        await shareModal.copyLink();

        await shareModal.verifyLinkCopied();
        expect(writeText).toHaveBeenCalledWith('https://drive.proton.me/urls/TOKEN1#PASSWORD1');
    });

    describe('members', () => {
        const member = 'member@example.com';
        const otherMember = 'other@example.com';
        // Role changes: SharingModal.browser.test.tsx (the member menu closes with an animation happy-dom doesn't run).

        // State transition: member -> removed, the others keep their access (EC: one of several members)
        it('removes one member and keeps the others', async () => {
            const { drive, uid } = createDriveWithMembers([
                { email: member, permissions: 'read' },
                { email: otherMember, permissions: 'read_write' },
            ]);
            await openSharingModal(driver, drive, uid);

            await shareModal.removeShareWithAddress(member);

            await shareModal.notification.verifyText(NotificationsText.successRemoveMember);
            await shareModal.verifyMemberState(otherMember, DropdownButtonsNames.editPermission);
            expect((await drive.getSharingInfo(uid))?.members.map(({ inviteeEmail }) => inviteeEmail)).toEqual([
                otherMember,
            ]);
        });

        // Boundary: removing the last member unshares the folder
        it('unshares the folder when its last member is removed', async () => {
            const { drive, uid } = createDriveWithMembers([{ email: member, permissions: 'read' }]);
            await openSharingModal(driver, drive, uid);

            await shareModal.removeShareWithAddress(member);

            await shareModal.notification.verifyText(NotificationsText.successRemoveMember);
            expect(await drive.getSharingInfo(uid)).toBeUndefined();
        });
    });
});

async function openSharingSettings(name: string) {
    await userEvent.click(screen.getByTestId('share-modal-settings'));
    await waitFor(() => screen.getByText(`Settings for ${name}`));
}

function makeContact(Email: string, Name: string) {
    return {
        ID: Email,
        ContactID: Email,
        Email,
        Name,
        LabelIDs: [],
        Defaults: 0,
        Order: 0,
        Type: [],
        LastUsedTime: 0,
    };
}
