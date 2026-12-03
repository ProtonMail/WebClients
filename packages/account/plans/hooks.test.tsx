import type { ReactNode } from 'react';
import { Provider } from 'react-redux';

import { act, renderHook, waitFor } from '@testing-library/react';

import { DEFAULT_PAYMENT_VENDOR_STATES, PLANS } from '@proton/payments/core/constants';
import type { PaymentStatus } from '@proton/payments/core/interface';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import { ProtonStoreContext } from '@proton/react-redux-store/ProtonStoreContext';
import type { ProtonThunkArguments } from '@proton/redux-shared-store-types/interface';
import { CacheType } from '@proton/redux-utilities/interface';
import { getTestStore } from '@proton/redux-utilities/testing/getTestStore';
import type { UserModel } from '@proton/shared/lib/interfaces/User';
import type { Plan } from '@proton/shared/lib/payments/plan/interface';

import { paymentStatusReducer } from '../paymentStatus';
import { subscriptionReducer } from '../subscription';
import { getModelState } from '../testing/getModelState';
import { userReducer } from '../user';
import { usePlansWithOffer } from './hooks';
import { getPlansThunk, plansReducer } from './index';

const regularPlan = { Name: PLANS.MAIL, Currency: 'USD', Pricing: { 1: 499 } } as Plan;
const offerPlan = { Name: PLANS.MAIL, Currency: 'USD', Pricing: { 1: 199 } } as Plan;

const apiMock = vi.fn();
let offerPrice = 199;

const setup = () => {
    const { store } = getTestStore({
        reducer: { ...userReducer, ...paymentStatusReducer, ...subscriptionReducer, ...plansReducer },
        preloadedState: {
            user: getModelState<UserModel>(undefined),
            paymentStatus: getModelState<PaymentStatus>({
                CountryCode: 'CH',
                State: null,
                VendorStates: DEFAULT_PAYMENT_VENDOR_STATES,
            }),
            subscription: {
                ...getModelState<Subscription>(undefined),
                meta: { ...getModelState(undefined).meta, type: 1 },
            },
        },
        extraThunkArguments: { api: apiMock } as unknown as ProtonThunkArguments,
    });

    const renderUsePlansWithOffer = (offer?: string) =>
        renderHook(() => usePlansWithOffer(offer), {
            wrapper: ({ children }: { children: ReactNode }) => (
                <Provider context={ProtonStoreContext} store={store}>
                    {children}
                </Provider>
            ),
        });

    return { store, renderUsePlansWithOffer };
};

const hasPlansRequest = (withOffer: boolean) =>
    apiMock.mock.calls.some(([{ url, params }]) => url === 'payments/v4/plans' && Boolean(params?.Offer) === withOffer);

beforeEach(() => {
    offerPrice = 199;
    apiMock.mockReset().mockImplementation(({ url, params }) => {
        if (url.includes('plans/default')) {
            return Promise.reject();
        }
        return Promise.resolve({ Plans: [params?.Offer ? { ...offerPlan, Pricing: { 1: offerPrice } } : regularPlan] });
    });
});

describe('usePlansWithOffer', () => {
    it('loads the plans priced with the offer once', async () => {
        const { store, renderUsePlansWithOffer } = setup();
        const { result } = renderUsePlansWithOffer('demo');

        expect(result.current).toEqual([undefined, true]);
        await waitFor(() => expect(result.current[1]).toBe(false));
        expect(result.current[0]?.plans[0].Pricing[1]).toBe(199);
        expect(hasPlansRequest(false)).toBe(false);

        offerPrice = 99;
        await act(() => store.dispatch(getPlansThunk({ offer: 'demo', cache: CacheType.None })));

        expect(result.current[0]?.plans[0].Pricing[1]).toBe(199);
    });

    it('loads nothing without an offer', () => {
        const { result } = setup().renderUsePlansWithOffer();

        expect(result.current).toEqual([undefined, false]);
        expect(apiMock).not.toHaveBeenCalled();
    });

    it('returns no plans when the plans with the offer fail to load', async () => {
        apiMock.mockRejectedValue(new Error('plans failed'));
        const { result } = setup().renderUsePlansWithOffer('demo');

        await waitFor(() => expect(result.current[1]).toBe(false));

        expect(result.current[0]).toBeUndefined();
    });
});
