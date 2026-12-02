import { fireEvent, render, screen } from '@testing-library/react';

import { useAllSubscriptions } from '@proton/account/allSubscriptions/hooks';
import { usePaymentMethods } from '@proton/account/paymentMethods/hooks';
import { useSubscription } from '@proton/account/subscription/hooks';
import { mockUseUser } from '@proton/account/testing/mockUseUser';
import { Loader } from '@proton/atoms/Loader/Loader';
import useModals from '@proton/components/hooks/useModals';
import { applyHOCs } from '@proton/components/testing/hocs/helpers';
import { defaultProtonConfig, withConfig } from '@proton/components/testing/with-config';
import { withEventManager } from '@proton/components/testing/with-event-manager';
import { withReduxStore } from '@proton/components/testing/with-redux-store';
import { FREE_SUBSCRIPTION, PAYMENT_METHOD_TYPES, PLANS } from '@proton/payments/core/constants';
import { buildSubscription } from '@proton/payments/testing/buildSubscription';
import { APPS } from '@proton/shared/lib/constants';
import { SubscriptionPlatform } from '@proton/shared/lib/payments/subscription/constants';

import PaymentMethodsSection from './PaymentMethodsSection';
import PaymentMethodsTable from './PaymentMethodsTable';

vi.mock('@proton/account/paymentMethods/hooks');
vi.mock('@proton/account/subscription/hooks');
vi.mock('@proton/account/allSubscriptions/hooks');
vi.mock('@proton/atoms/Portal/Portal');
vi.mock('@proton/components/hooks/useModals', () => ({
    default: vi.fn().mockReturnValue({ createModal: vi.fn() }),
}));

vi.mock('@proton/atoms/Loader/Loader');
vi.mock('./PaymentMethodsTable');

const PaymentMethodsSectionContext = applyHOCs(
    withEventManager(),
    withConfig({
        ...defaultProtonConfig,
        APP_NAME: 'proton-vpn-settings',
    }),
    withReduxStore()
)(PaymentMethodsSection);

describe('PaymentMethodsSection', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        mockUseUser();
        vi.mocked(usePaymentMethods).mockReturnValue([[], false]);
        vi.mocked(useSubscription).mockReturnValue([FREE_SUBSCRIPTION as any, false]);
        vi.mocked(useAllSubscriptions).mockReturnValue([[], false]);
        vi.mocked(useModals).mockReturnValue({
            createModal: vi.fn(),
        } as any);

        vi.mocked(Loader).mockImplementation(() => <>Loader</>);
        vi.mocked(PaymentMethodsTable).mockImplementation(() => <>PaymentMethodsTable</>);
    });

    it('should render <Loading> if payment methods are loading', () => {
        const usePaymentMethodsMock = vi.mocked(usePaymentMethods);
        usePaymentMethodsMock.mockReturnValue([[], true]);

        const { container } = render(<PaymentMethodsSectionContext app={APPS.PROTONMAIL} />);

        expect(container).toHaveTextContent('Loader');
    });

    it('should render <Loading> if subscriptions are loading', () => {
        vi.mocked(useAllSubscriptions).mockReturnValue([undefined, true]);

        const { container } = render(<PaymentMethodsSectionContext app={APPS.PROTONMAIL} />);

        expect(container).toHaveTextContent('Loader');
    });

    it('should name both stores when the subscriptions come from Google Play and the Apple App Store', () => {
        const androidMail = buildSubscription(PLANS.MAIL, {
            ID: 'android-mail',
            External: SubscriptionPlatform.Android,
        });
        const iosLumo = buildSubscription(PLANS.LUMO, { ID: 'ios-lumo', External: SubscriptionPlatform.iOS });
        vi.mocked(useSubscription).mockReturnValue([{ ...androidMail, SecondarySubscriptions: [iosLumo] }, false]);
        vi.mocked(useAllSubscriptions).mockReturnValue([[androidMail, iosLumo], false]);

        render(<PaymentMethodsSectionContext app={APPS.PROTONMAIL} />);
        fireEvent.click(screen.getByRole('button', { name: 'Add credit / debit card' }));

        expect(screen.getByText('Manage your subscriptions on Google Play and Apple App Store')).toBeInTheDocument();
        expect(screen.getAllByTestId('InAppPurchaseModal/text').map((element) => element.textContent)).toEqual([
            expect.stringContaining('go to the store you used for each plan'),
        ]);
    });

    it('should render the main contanet otherwise', () => {
        const { container } = render(<PaymentMethodsSectionContext app={APPS.PROTONMAIL} />);

        expect(container).toHaveTextContent('PaymentMethodsTable');
    });

    it('should show the paypal button only if there is not paypal payment yet', () => {
        const { container } = render(<PaymentMethodsSectionContext app={APPS.PROTONMAIL} />);
        expect(container).toHaveTextContent('Add PayPal');
    });

    it('should NOT show the paypal button only if there is already paypal payment', () => {
        vi.mocked(usePaymentMethods).mockReturnValue([
            [
                {
                    Order: 1,
                    ID: 'id123',
                    Type: PAYMENT_METHOD_TYPES.CHARGEBEE_PAYPAL,
                    Details: {
                        BillingAgreementID: 'BillingAgreementID123',
                        PayerID: 'PayerID123',
                        Payer: 'Arthur Morgan',
                    },
                },
            ],
            false,
        ]);

        const { container } = render(<PaymentMethodsSectionContext app={APPS.PROTONMAIL} />);
        expect(container).not.toHaveTextContent('Add PayPal');
    });
});
