import { describe, expect, it } from 'vitest';

import { MemberRole } from '../../../sdk';
import { createFakeDriveVolume } from './fakeDriveVolume';
import { serveSharedWithMe } from './fakeSharedWithMe';

const createClients = () => {
    const clients = createFakeDriveVolume({ mine: { name: 'mine.txt' } });
    serveSharedWithMe(
        clients,
        {
            shared: { name: 'shared.txt', permissions: 'read_write' },
            invited: { name: 'invited.txt', invitation: true },
        },
        { invitee: 'me@example.com' }
    );
    return clients;
};

describe('serveSharedWithMe', () => {
    it('lists the shared nodes with the membership of the user, and still serves the own nodes', async () => {
        const { drive } = createClients();

        expect(await Array.fromAsync(drive.iterateSharedWithMeNodeUids())).toEqual(['other~shared']);
        expect(await drive.getNode('other~shared')).toMatchObject({
            deprecatedShareId: 'shared-shared',
            directRole: MemberRole.Editor,
            membership: { role: MemberRole.Editor, acceptedBy: { ok: true, value: 'me@example.com' } },
        });
        expect((await drive.getNode('volume~mine')).name).toEqual({ ok: true, value: 'mine.txt' });
        const nodes = await Array.fromAsync(drive.iterateNodes(['other~shared', 'volume~mine']));
        expect(nodes.map((node) => ('uid' in node ? node.uid : node.missingUid))).toEqual([
            'other~shared',
            'volume~mine',
        ]);
    });

    it('lists them after the folders the volume shares with the user', async () => {
        const clients = createFakeDriveVolume({ team: { name: 'Team', sharedWithMe: 'read', children: {} } });
        serveSharedWithMe(clients, { shared: { name: 'shared.txt' } }, { invitee: 'me@example.com' });

        expect(await Array.fromAsync(clients.drive.iterateSharedWithMeNodeUids())).toEqual([
            'volume~team',
            'other~shared',
        ]);
    });

    it('lists the invitations, which the user accepts or rejects', async () => {
        const { drive } = createClients();

        const [invitation] = await Array.fromAsync(drive.iterateInvitations());
        expect(invitation).toMatchObject({
            uid: 'shared-invited~invitation-invited',
            inviteeEmail: 'me@example.com',
            role: MemberRole.Viewer,
            node: { uid: 'other~invited' },
        });

        await drive.acceptInvitation(invitation.uid);
        expect(await Array.fromAsync(drive.iterateInvitations())).toEqual([]);
        expect(await Array.fromAsync(drive.iterateSharedWithMeNodeUids())).toEqual(['other~shared', 'other~invited']);
    });

    it('removes a rejected invitation, and a left node from Shared with me', async () => {
        const { drive } = createClients();

        await drive.rejectInvitation('shared-invited~invitation-invited');
        await drive.leaveSharedNode('other~shared');

        expect(await Array.fromAsync(drive.iterateInvitations())).toEqual([]);
        expect(await Array.fromAsync(drive.iterateSharedWithMeNodeUids())).toEqual([]);
    });
});
