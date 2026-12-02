import { UpsellModalTypes } from '@proton/meet/types/types';

import { getLeaveModalType } from './useShowMeetingEnded';

const user = { isGuest: false, isLocalParticipantAdminOrHost: false, isPaidUser: false, isSubUser: false };

describe('getLeaveModalType', () => {
    it.each([
        ['a guest host', { isGuest: true, isLocalParticipantAdminOrHost: true }, UpsellModalTypes.HostFreeAccount],
        ['a guest participant', { isGuest: true }, UpsellModalTypes.GuestAccount],
        ['a free host', { isLocalParticipantAdminOrHost: true }, UpsellModalTypes.HostFreeAccount],
        ['a paid host', { isLocalParticipantAdminOrHost: true, isPaidUser: true }, UpsellModalTypes.HostPaidAccount],
        ['a sub-user host', { isLocalParticipantAdminOrHost: true, isSubUser: true }, UpsellModalTypes.HostPaidAccount],
        ['a free participant', {}, UpsellModalTypes.FreeAccount],
        ['a paid participant', { isPaidUser: true }, UpsellModalTypes.PaidAccount],
        ['a sub-user participant', { isSubUser: true }, UpsellModalTypes.PaidAccount],
    ])('shows %s the matching post-call modal', (_, overrides, expected) => {
        expect(getLeaveModalType({ ...user, ...overrides })).toBe(expected);
    });
});
