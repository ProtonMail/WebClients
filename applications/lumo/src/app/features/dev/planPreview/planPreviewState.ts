import type { Dispatch } from '@reduxjs/toolkit';

import { entitlementsFulfilled, entitlementsThunk } from '@proton/account/entitlements';
import { type OrganizationValueType, organizationFulfilled, organizationThunk } from '@proton/account/organization';
import { type SubscriptionValueType, subscriptionFulfilled } from '@proton/account/subscription';
import { userFulfilled } from '@proton/account/user';
import type { Entitlements } from '@proton/payments/core/entitlements/interface';
import type { FreeSubscription } from '@proton/payments/core/interface';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import { CacheType } from '@proton/redux-utilities/interface';
import type { OrganizationExtended } from '@proton/shared/lib/interfaces/Organization';
import type { UserModel } from '@proton/shared/lib/interfaces/User';
import noop from '@proton/utils/noop';

import type { AppStartListening, LumoState } from '../../../redux/store';

/**
 * The debug pane's plan preview: the account values the app shows instead of the real ones, so a tester can see the
 * app as a user on another plan would. UI only: the server still applies the real plan.
 *
 * Kept small and free of test data, as the persistence listener imports it into the main bundle.
 */
export interface AccountValues {
    user: UserModel;
    subscription: { value: Subscription | FreeSubscription; type: SubscriptionValueType };
    organization: { value: OrganizationExtended; type: OrganizationValueType } | undefined;
    entitlements: Entitlements | undefined;
}

interface PlanPreview {
    personaId: string;
    fake: AccountValues;
    /** The real values, kept up to date while the preview runs, restored when it stops. */
    real: AccountValues;
}

let preview: PlanPreview | undefined;
const subscribers = new Set<() => void>();

const notify = () => subscribers.forEach((subscriber) => subscriber());

/** For `useSyncExternalStore`. */
export const subscribeToPlanPreview = (subscriber: () => void) => {
    subscribers.add(subscriber);
    return () => {
        subscribers.delete(subscriber);
    };
};

export const getPlanPreviewPersonaId = () => preview?.personaId;

const readAccountValues = (state: LumoState): AccountValues => ({
    user: state.user.value as UserModel,
    subscription: {
        value: state.subscription.value as Subscription | FreeSubscription,
        type: state.subscription.meta.type,
    },
    organization: state.organization.value
        ? { value: state.organization.value, type: state.organization.meta.type }
        : undefined,
    entitlements: state.entitlements.value,
});

/** The real account values, also while a preview shows others: personas are built on them. */
export const getRealAccountValues = (state: LumoState): AccountValues => preview?.real ?? readAccountValues(state);

type AccountSlice = 'user' | 'subscription' | 'organization' | 'entitlements';
const ALL_SLICES: AccountSlice[] = ['user', 'subscription', 'organization', 'entitlements'];

const dispatchAccountValues = (dispatch: Dispatch, values: AccountValues, slices = ALL_SLICES) => {
    if (slices.includes('user')) {
        dispatch(userFulfilled(values.user));
    }
    if (slices.includes('subscription')) {
        dispatch(subscriptionFulfilled(values.subscription));
    }
    if (slices.includes('organization') && values.organization) {
        dispatch(organizationFulfilled(values.organization));
    }
    if (slices.includes('entitlements') && values.entitlements) {
        dispatch(entitlementsFulfilled(values.entitlements));
    }
};

/** The slices whose value isn't the preview's: a refetch or a server event replaced it. */
const getOverwrittenSlices = (state: LumoState, fake: AccountValues): AccountSlice[] => {
    return ALL_SLICES.filter((slice) => {
        switch (slice) {
            case 'user':
                return state.user.value !== fake.user;
            case 'subscription':
                return state.subscription.value !== fake.subscription.value;
            case 'organization':
                return fake.organization !== undefined && state.organization.value !== fake.organization.value;
            case 'entitlements':
                return fake.entitlements !== undefined && state.entitlements.value !== fake.entitlements;
        }
    });
};

export const startPlanPreview = (
    dispatch: Dispatch,
    state: LumoState,
    { personaId, fake }: { personaId: string; fake: AccountValues }
) => {
    preview = { personaId, fake, real: preview?.real ?? readAccountValues(state) };
    dispatchAccountValues(dispatch, fake);
    notify();
};

export const stopPlanPreview = (dispatch: Dispatch) => {
    if (!preview) {
        return;
    }
    const { real } = preview;
    preview = undefined;
    dispatchAccountValues(dispatch, real);
    // Not loaded before the preview: load the real values rather than keep the preview's.
    const dispatchThunk = dispatch as (action: unknown) => Promise<unknown>;
    if (!real.organization) {
        dispatchThunk(organizationThunk({ cache: CacheType.None })).catch(noop);
    }
    if (!real.entitlements) {
        dispatchThunk(entitlementsThunk({ cache: CacheType.None })).catch(noop);
    }
    notify();
};

/** The state to persist: always the real account values, never the preview's. */
export const withRealAccountValues = (state: LumoState): LumoState => {
    if (!preview) {
        return state;
    }
    const { real } = preview;
    return {
        ...state,
        user: { ...state.user, value: real.user },
        subscription: {
            ...state.subscription,
            value: real.subscription.value,
            meta: { ...state.subscription.meta, type: real.subscription.type },
        },
        organization: {
            ...state.organization,
            value: real.organization?.value,
            meta: { ...state.organization.meta, type: real.organization?.type ?? state.organization.meta.type },
        },
        entitlements: { ...state.entitlements, value: real.entitlements },
    };
};

/**
 * Keeps the preview on screen: when a refetch or a server event replaces an account value, keeps the new value as the
 * real one and puts the preview's back.
 */
export const startPlanPreviewListener = (startListening: AppStartListening) => {
    startListening({
        predicate: (_action, currentState) => {
            return preview !== undefined && getOverwrittenSlices(currentState, preview.fake).length > 0;
        },
        effect: (_action, { dispatch, getState }) => {
            if (!preview) {
                return;
            }
            const state = getState();
            const slices = getOverwrittenSlices(state, preview.fake);
            const current = readAccountValues(state);
            preview.real = {
                user: slices.includes('user') ? current.user : preview.real.user,
                subscription: slices.includes('subscription') ? current.subscription : preview.real.subscription,
                organization: slices.includes('organization') ? current.organization : preview.real.organization,
                entitlements: slices.includes('entitlements') ? current.entitlements : preview.real.entitlements,
            };
            dispatchAccountValues(dispatch, preview.fake, slices);
        },
    });
};
