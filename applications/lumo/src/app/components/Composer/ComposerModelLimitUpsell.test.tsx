import { render, screen } from '@testing-library/react';

import { markModelLimitExhausted, setRemainingLimits } from '../../services/usageLimitsStore';
import { ComposerMode, LUMO_USER_TYPE } from '../../types';
import { ComposerModelLimitUpsell } from './ComposerModelLimitUpsell';

let plan = { hasLumoPlus: true, lumoUserType: LUMO_USER_TYPE.PAID };
let planOptions: { upgradePlanName?: string; upgradeAction: string } = { upgradeAction: 'none' };
let modelTier = 'lumo-lite';
let isLumoPlans2026 = true;
let tierErrors: { errorMessage: string }[] = [];

vi.mock('@proton/unleash/useFlag', () => ({ useFlag: () => isLumoPlans2026 }));
vi.mock('../../hooks/useLumoPlan', () => ({ useLumoPlan: () => plan }));
vi.mock('../../features/plan/useLumoPlanOptions', () => ({ useLumoPlanOptions: () => planOptions }));
vi.mock('../../providers/ModelTierProvider', () => ({
    getSelectedModelTier: (tier: string) => tier,
    useModelTier: () => ({ modelTier }),
}));
vi.mock('../../redux/hooks', () => ({ useLumoSelector: () => tierErrors }));
vi.mock('../../upsells/components/UpsellCard', () => ({
    default: ({ error }: { error: { errorTitle: string; errorMessage: string } }) => (
        <div>
            <p>{error.errorTitle}</p>
            <p data-testid="message">{error.errorMessage}</p>
        </div>
    ),
}));

const renderCard = () => {
    return render(<ComposerModelLimitUpsell composerMode={ComposerMode.NEW_CONVERSATION} />);
};

describe('ComposerModelLimitUpsell', () => {
    beforeEach(() => {
        plan = { hasLumoPlus: true, lumoUserType: LUMO_USER_TYPE.PAID };
        planOptions = { upgradeAction: 'none' };
        modelTier = 'lumo-lite';
        isLumoPlans2026 = true;
        tierErrors = [{ errorMessage: 'stored message' }];
        localStorage.clear();
    });

    it('offers the next plan to a paid user who can upgrade', () => {
        planOptions = { upgradeAction: 'plan-cards', upgradePlanName: 'Lumo Ultra' };
        setRemainingLimits({ lite: 0, max: 0, images: 10 });
        markModelLimitExhausted('lite', 'lumo-lite');

        renderCard();
        expect(screen.getByTestId('message').textContent).toBe('Upgrade to Lumo Ultra for more messages.');
    });

    it('tells an Ultra user to try later when both models are used up', () => {
        setRemainingLimits({ lite: 0, max: 0, images: 10 });
        markModelLimitExhausted('lite', 'lumo-lite');

        renderCard();
        expect(screen.getByTestId('message').textContent).toBe('Try again later.');
    });

    it('names the model the composer moved an Ultra user to', () => {
        modelTier = 'lumo-lite';
        setRemainingLimits({ lite: 400, max: 0, images: 10 });
        markModelLimitExhausted('max', 'lumo-max');

        renderCard();
        expect(screen.getByTestId('message').textContent).toBe(
            "We've switched you to Lumo 2.0 Lite, which is still available."
        );
    });

    it('points a managed seat to the admin and the model still available', () => {
        planOptions = { upgradeAction: 'admin' };
        modelTier = 'apertus-15';
        setRemainingLimits({ lite: 0, max: 30, images: 10 });
        markModelLimitExhausted('lite', 'apertus-15');

        renderCard();
        expect(screen.getByTestId('message').textContent).toBe(
            'Switch to Lumo 2.0 Max, try again later, or talk to your admin about a higher plan.'
        );
    });

    it('promises higher chat limits to free users with the Lumo 2026 plans', () => {
        plan = { hasLumoPlus: false, lumoUserType: LUMO_USER_TYPE.FREE };
        planOptions = { upgradeAction: 'lumo-plus' };
        setRemainingLimits({ lite: 0, max: 0, images: 10 });
        markModelLimitExhausted('lite', 'lumo-lite');

        renderCard();
        expect(screen.getByTestId('message').textContent).toContain('higher chat limits');
    });

    it('keeps the old free copy with the flag off', () => {
        isLumoPlans2026 = false;
        plan = { hasLumoPlus: false, lumoUserType: LUMO_USER_TYPE.FREE };
        planOptions = { upgradeAction: 'lumo-plus' };
        setRemainingLimits({ lite: 0, max: 0, images: 10 });
        markModelLimitExhausted('lite', 'lumo-lite');

        renderCard();
        expect(screen.getByTestId('message').textContent).toContain('unlimited chats');
    });

    it('shows nothing while the pool still has messages', () => {
        setRemainingLimits({ lite: 50, max: 50, images: 10 });
        markModelLimitExhausted('lite', 'lumo-lite');
        setRemainingLimits({ lite: 50, max: 50, images: 10 });

        const { container } = renderCard();
        expect(container.textContent).toBe('');
    });
});
