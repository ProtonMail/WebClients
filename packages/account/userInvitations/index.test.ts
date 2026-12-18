import { PLANS } from '@proton/payments/core/constants';
import type { ProtonThunkArguments } from '@proton/redux-shared-store-types/interface';
import { getTestStore } from '@proton/redux-utilities/testing/getTestStore';
import { ORGANIZATION_STATE, OrganizationPlanFlag } from '@proton/shared/lib/constants';
import type { OrganizationExtended } from '@proton/shared/lib/interfaces/Organization';
import type { PendingInvitation } from '@proton/shared/lib/interfaces/PendingInvitation';
import type { UserModel } from '@proton/shared/lib/interfaces/User';

import { organizationActions, organizationReducer } from '../organization';
import { getModelState } from '../testing/getModelState';
import { userReducer } from '../user';
import { selectUserInvitations, userInvitationsListener, userInvitationsReducer } from './index';

const organization = {
    ID: 'org-id',
    PlanName: PLANS.MAIL,
    PlanFlags: OrganizationPlanFlag.Mail,
    MaxSpace: 15,
    MaxAddresses: 10,
    MaxMembers: 1,
    State: ORGANIZATION_STATE.ACTIVE,
    UsedSpace: 1,
} as OrganizationExtended;

const organizationState = {
    ...getModelState(organization),
    meta: { ...getModelState(organization).meta, type: 1 },
};

const staleInvitation = { ID: 'invitation-id', Validation: { Valid: false } } as unknown as PendingInvitation;
const refreshedInvitation = { ID: 'invitation-id', Validation: { Valid: true } } as unknown as PendingInvitation;

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const setup = () => {
    const api = vi.fn().mockResolvedValue({ UserInvitations: [refreshedInvitation] });
    const { store, startListening } = getTestStore({
        reducer: { ...userReducer, ...organizationReducer, ...userInvitationsReducer },
        preloadedState: {
            user: getModelState({ Subscribed: 1, isPaid: true } as UserModel),
            organization: organizationState,
            userInvitations: getModelState([staleInvitation]),
        },
        extraThunkArguments: { api } as unknown as ProtonThunkArguments,
    });
    userInvitationsListener(startListening);

    const updateOrganization = async (Organization: Partial<OrganizationExtended>) => {
        store.dispatch(organizationActions.update({ Organization }));
        await settle();
    };

    return { store, api, updateOrganization };
};

describe('userInvitationsListener', () => {
    it.each([
        { field: 'PlanFlags', change: { PlanFlags: OrganizationPlanFlag.Mail | OrganizationPlanFlag.Pass } },
        { field: 'MaxSpace', change: { MaxSpace: 500 } },
        { field: 'MaxAddresses', change: { MaxAddresses: 15 } },
        { field: 'MaxMembers', change: { MaxMembers: 2 } },
        { field: 'State', change: { State: ORGANIZATION_STATE.DELINQUENT } },
    ] satisfies { field: string; change: Partial<OrganizationExtended> }[])(
        'refetches the invitations when the organization $field changes',
        async ({ change }) => {
            const { store, api, updateOrganization } = setup();

            await updateOrganization(change);

            expect(api).toHaveBeenCalledTimes(1);
            expect(selectUserInvitations(store.getState()).value).toEqual([refreshedInvitation]);
        }
    );

    it('keeps the invitations when only the plan name or used space changes', async () => {
        const { store, api, updateOrganization } = setup();

        await updateOrganization({ PlanName: PLANS.BUNDLE, UsedSpace: 5 });

        expect(api).not.toHaveBeenCalled();
        expect(selectUserInvitations(store.getState()).value).toEqual([staleInvitation]);
    });
});
