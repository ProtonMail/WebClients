import { act } from 'react';
import type { Root } from 'react-dom/client';
import { createRoot } from 'react-dom/client';

import { CYCLE, PLANS } from '@proton/payments/core/constants';

import { PlanPairModal } from './PlanPairModal';

const openSubscriptionModal = vi.fn();
let plansMap: Record<string, unknown> = {};

vi.mock('@proton/account/plans/hooks', () => ({ usePlans: () => [{ plans: [] }] }));
vi.mock('@proton/payments-hooks/subscription/subscriptionModalContext', () => ({
    useSubscriptionModal: () => [openSubscriptionModal, false],
}));
vi.mock('@proton/payments-hooks/ui/hooks/usePreferredPlansMap', () => ({
    usePreferredPlansMap: () => ({ plansMap, plansMapLoading: false, preferredCurrency: 'EUR' }),
}));

const plan = (Title: string, yearly: number) => ({ Title, Currency: 'EUR', Pricing: { [CYCLE.YEARLY]: yearly } });

let root: Root;
let container: HTMLDivElement;

beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    openSubscriptionModal.mockReset();
    plansMap = {
        [PLANS.LUMO_BASIC]: plan('Lumo Basic', 4788),
        [PLANS.BUNDLE]: plan('Proton Unlimited', 11988),
        [PLANS.LUMO_ULTRA]: plan('Lumo Ultra', 23988),
        [PLANS.LUMO_BUSINESS]: plan('Lumo Professional', 14388),
    };
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
});

afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
});

const render = (pair: 'paid' | 'api') => {
    const onClose = vi.fn();
    act(() => root.render(<PlanPairModal modalProps={{ open: true, onClose, onExit: vi.fn() }} pair={pair} />));
    const buttons = [...document.body.querySelectorAll('button')].filter((b) => b.textContent?.startsWith('Get '));
    return { onClose, names: buttons.map((b) => b.textContent), buttons };
};

describe('PlanPairModal', () => {
    it('offers Lumo Basic and Proton Unlimited to a free account', () => {
        expect(render('paid').names).toEqual(['Get Lumo Basic', 'Get Proton Unlimited']);
    });

    it('offers Lumo Ultra and Lumo Professional to a paid account', () => {
        expect(render('api').names).toEqual(['Get Lumo Ultra', 'Get Lumo Professional']);
    });

    it('opens the checkout for the plan chosen, and closes', () => {
        const { buttons, onClose } = render('paid');
        act(() => buttons[1].click());
        expect(onClose).toHaveBeenCalled();
        expect(openSubscriptionModal).toHaveBeenCalledWith(
            expect.objectContaining({ plan: PLANS.BUNDLE, cycle: CYCLE.YEARLY, disablePlanSelection: true })
        );
    });

    it('leaves out a plan that is not on sale', () => {
        delete plansMap[PLANS.LUMO_BUSINESS];
        expect(render('api').names).toEqual(['Get Lumo Ultra']);
    });
});
