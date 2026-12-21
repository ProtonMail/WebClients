import { configureStore, createListenerMiddleware } from '@reduxjs/toolkit';

import { entitlementsReducer } from '@proton/account/entitlements';
import { organizationReducer } from '@proton/account/organization';
import { subscriptionReducer } from '@proton/account/subscription';
import { userFulfilled, userReducer } from '@proton/account/user';
import { ADDON_NAMES, CYCLE, PLANS } from '@proton/payments/core/constants';
import { EntitlementName } from '@proton/payments/core/entitlements/entitlement-names';
import { getEntitlementQuantityForMember } from '@proton/payments/core/entitlements/helpers';
import { EntitlementScope, EntitlementType } from '@proton/payments/core/entitlements/interface';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import { toSubscriptionList } from '@proton/payments/core/subscription/multi-subscription-context';
import { buildEntitlementCatalog, catalogEntry } from '@proton/payments/testing/buildEntitlementCatalog';
import { USER_ROLES } from '@proton/shared/lib/constants';
import type { User } from '@proton/shared/lib/interfaces/User';
import type { Plan } from '@proton/shared/lib/payments/plan/interface';
import { getPlanName } from '@proton/shared/lib/payments/subscription/helpers/plan-info';
import { formatUser } from '@proton/shared/lib/user/helpers';

import type { AppStartListening, LumoState } from '../../../redux/store';
import { PERSONAS, buildPersonaAccountValues } from './personas';
import {
    getPlanPreviewPersonaId,
    startPlanPreview,
    startPlanPreviewListener,
    stopPlanPreview,
    withRealAccountValues,
} from './planPreviewState';

const memberLimit = (name: EntitlementName, Quantity: number) =>
    catalogEntry(name, { Type: EntitlementType.Value, Quantity, Scope: EntitlementScope.Member });

const catalog = buildEntitlementCatalog(
    {
        [PLANS.VISIONARY]: [memberLimit(EntitlementName.LumoWeeklyImages, 200)],
        [PLANS.LUMO]: [memberLimit(EntitlementName.LumoWeeklyImages, 150)],
        [PLANS.MAIL]: [EntitlementName.FlagsInbox],
    },
    { [ADDON_NAMES.LUMO_FAMILY]: [memberLimit(EntitlementName.LumoWeeklyImages, 150)] }
);

const realUser = formatUser({
    ID: 'real',
    Name: 'real',
    Role: USER_ROLES.FREE_ROLE,
    Subscribed: 0,
    NumLumo: 0,
} as User);

const build = (id: string, realPlans: Plan[] = []) => {
    const persona = PERSONAS.find((candidate) => candidate.id === id)!;
    return buildPersonaAccountValues({ persona, realUser, realOrganization: undefined, catalog, realPlans });
};

describe('personas', () => {
    it('gives a Visionary member a seat, the organization plan and no readable subscription', () => {
        const values = build('visionary-member');

        expect(values.user.isMember).toBe(true);
        expect(values.user.NumLumo).toBe(1);
        expect(toSubscriptionList(values.subscription.value)).toEqual([]);
        expect(values.organization?.value.PlanName).toBe(PLANS.VISIONARY);
        expect(getEntitlementQuantityForMember(values.entitlements, EntitlementName.LumoWeeklyImages)).toBe(200);
    });

    it('holds two subscriptions, the first one primary, with the highest grant of each', () => {
        const values = build('visionary-and-lumo-plus');
        const subscriptions = toSubscriptionList(values.subscription.value);

        expect(subscriptions.map((subscription) => getPlanName(subscription))).toEqual([PLANS.VISIONARY, PLANS.LUMO]);
        expect(new Set(subscriptions.map(({ ID }) => ID)).size).toBe(2);
        expect(values.organization?.value.PlanName).toBe(PLANS.VISIONARY);
        expect(getEntitlementQuantityForMember(values.entitlements, EntitlementName.LumoWeeklyImages)).toBe(200);
    });

    it('builds Lumo Basic and Ultra, which the test plan data lacks, with their own plan names', () => {
        expect(getPlanName(toSubscriptionList(build(`${PLANS.LUMO_ULTRA}-yearly`).subscription.value)[0])).toBe(
            PLANS.LUMO_ULTRA
        );
        expect(getPlanName(toSubscriptionList(build(`${PLANS.LUMO_BASIC}-monthly`).subscription.value)[0])).toBe(
            PLANS.LUMO_BASIC
        );
    });

    it('prices a subscription like the real plan, in its currency', () => {
        const realPlus = {
            Name: PLANS.LUMO,
            Currency: 'CHF',
            Pricing: { [CYCLE.MONTHLY]: 2499, [CYCLE.YEARLY]: 23988 },
        } as Plan;
        const [subscription] = toSubscriptionList(build(`${PLANS.LUMO}-monthly`, [realPlus]).subscription.value);

        expect(subscription).toMatchObject({ Currency: 'CHF', Amount: 2499, RenewAmount: 2499, BaseRenewAmount: 2499 });
        expect(subscription.Plans[0]).toMatchObject({ Name: PLANS.LUMO, Currency: 'CHF', Amount: 2499 });
    });

    it('makes the free persona free', () => {
        const values = build('free');

        expect(values.user.isFree).toBe(true);
        expect(toSubscriptionList(values.subscription.value)).toEqual([]);
        expect(values.organization?.value.PlanName).toBeUndefined();
    });

    it('has a unique id for every persona', () => {
        expect(new Set(PERSONAS.map(({ id }) => id)).size).toBe(PERSONAS.length);
    });
});

describe('plan preview', () => {
    const setup = () => {
        const listener = createListenerMiddleware();
        const store = configureStore({
            reducer: { ...userReducer, ...subscriptionReducer, ...organizationReducer, ...entitlementsReducer },
            middleware: (getDefault) => getDefault({ serializableCheck: false }).prepend(listener.middleware),
        });
        startPlanPreviewListener(listener.startListening as unknown as AppStartListening);
        store.dispatch(userFulfilled(realUser));
        const getState = () => store.getState() as unknown as LumoState;
        return { store, getState };
    };

    afterEach(() => {
        // The preview is module state: leave none for the next test.
        const { store } = setup();
        stopPlanPreview(store.dispatch);
    });

    it('shows the persona, keeps it through a refetch, and restores the latest real values', () => {
        const { store, getState } = setup();
        const fake = build('visionary');

        startPlanPreview(store.dispatch, getState(), { personaId: 'visionary', fake });
        expect(getPlanPreviewPersonaId()).toBe('visionary');
        expect(getState().user.value).toBe(fake.user);
        expect(getPlanName(getState().subscription.value as Subscription)).toBe(PLANS.VISIONARY);

        // A refetch brings the real user back: the preview stays, and the refetched user becomes the real one.
        const refetchedUser = formatUser({ ...realUser, Name: 'refetched' });
        store.dispatch(userFulfilled(refetchedUser));
        expect(getState().user.value).toBe(fake.user);

        stopPlanPreview(store.dispatch);
        expect(getPlanPreviewPersonaId()).toBeUndefined();
        expect(getState().user.value).toBe(refetchedUser);
    });

    it('persists the real account values, never the preview', () => {
        const { store, getState } = setup();

        startPlanPreview(store.dispatch, getState(), { personaId: 'visionary', fake: build('visionary') });

        expect(withRealAccountValues(getState()).user.value).toBe(realUser);
        expect(withRealAccountValues(getState()).organization.value?.PlanName).not.toBe(PLANS.VISIONARY);
    });
});
