import { act, screen } from '@testing-library/react';

import { renderWithProviders } from '@proton/payments-hooks/testing/renderWithProviders';
import { CYCLE, PLANS } from '@proton/payments/core/constants';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import { buildEntitlementCatalog } from '@proton/payments/testing/buildEntitlementCatalog';
import { buildSubscription } from '@proton/payments/testing/buildSubscription';
import { prodCatalogGrantsForTesting } from '@proton/payments/testing/prodCatalogGrantsForTesting';

import TrialEndedModal from './TrialEndedModal';

vi.mock('@proton/atoms/Portal/Portal');

let mockSubscriptions: Subscription[];
vi.mock('@proton/account/allSubscriptions/hooks', () => ({
    useAllSubscriptions: () => [mockSubscriptions, false],
}));

vi.mock('@proton/account/entitlementCatalog/hooks', () => ({
    useEntitlementCatalog: () => [buildEntitlementCatalog(prodCatalogGrantsForTesting), false],
}));

let mockPaymentMethods: unknown[];
const mockGetPaymentMethods = vi.fn(() => Promise.resolve(mockPaymentMethods));
vi.mock('@proton/account/paymentMethods/hooks', () => ({
    useGetPaymentMethods: () => mockGetPaymentMethods,
}));

vi.mock('@proton/components/hooks/useModals', () => ({
    __esModule: true,
    default: () => ({ createModal: vi.fn() }),
}));

vi.mock('@proton/components/containers/desktop/useRedirectToAccountApp', () => ({
    useRedirectToAccountApp: () => () => false,
}));

const renderModal = () => renderWithProviders(<TrialEndedModal open onClose={vi.fn()} onExit={vi.fn()} />);

const lumoPlus = buildSubscription(PLANS.LUMO, { ID: 'lumo', Cycle: CYCLE.MONTHLY });
const mailEssentials = buildSubscription(PLANS.MAIL_PRO, { ID: 'mail-pro', Cycle: CYCLE.YEARLY });

describe('TrialEndedModal', () => {
    beforeEach(() => {
        mockPaymentMethods = [{ ID: 'card' }];
        mockGetPaymentMethods.mockClear();
    });

    it('names the B2B plan and its cycle when a B2C subscription is listed first', async () => {
        mockSubscriptions = [lumoPlus, mailEssentials];

        renderModal();

        expect(await screen.findByText('Your Mail Essentials subscription has started')).toBeInTheDocument();
        expect(screen.getByText(/converted to a 12-month subscription/)).toBeInTheDocument();
    });

    it('names the B2B plan in the version without a payment method', async () => {
        mockPaymentMethods = [];
        mockSubscriptions = [lumoPlus, mailEssentials];

        renderModal();

        expect(await screen.findByText(/Mail Essentials/)).toBeInTheDocument();
        expect(screen.queryByText(/Lumo/)).not.toBeInTheDocument();
    });

    it('renders nothing without a B2B subscription', async () => {
        mockSubscriptions = [lumoPlus];

        const { container } = renderModal();

        await act(() => Promise.resolve());
        expect(mockGetPaymentMethods).not.toHaveBeenCalled();
        expect(container).toBeEmptyDOMElement();
    });

    it('renders nothing for a member who cannot read the subscriptions', async () => {
        mockSubscriptions = [];

        const { container } = renderModal();

        await act(() => Promise.resolve());
        expect(mockGetPaymentMethods).not.toHaveBeenCalled();
        expect(container).toBeEmptyDOMElement();
    });
});
