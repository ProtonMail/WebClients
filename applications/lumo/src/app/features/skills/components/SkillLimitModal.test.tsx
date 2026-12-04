import { render, screen } from '@testing-library/react';

import { PLANS } from '@proton/payments/core/constants';

import { SkillLimitModal } from './SkillLimitModal';

vi.mock('../../../components/Modals/LumoLimitUpsellModal', () => ({
    LumoLimitUpsellModal: ({ feature, plan }: { feature: string; plan: string }) => (
        <div data-testid="limit-upsell">{`${feature}:${plan}`}</div>
    ),
}));
vi.mock('../../../components/Modals/LumoPlusLimitModal', () => ({
    LumoPlusLimitModal: () => <div data-testid="legacy-upsell" />,
}));

describe('SkillLimitModal', () => {
    it.each([
        ['limit', 'skills'],
        ['skill-sets', 'skill-sets'],
    ] as const)('uses the Lumo 2026 popup for the %s block when LumoPlans2026 is on', (block, feature) => {
        render(
            <SkillLimitModal open block={block} maxActiveSkills={5} upgradePath="checkout" upgradePlan={PLANS.LUMO} />
        );
        expect(screen.getByTestId('limit-upsell')).toHaveTextContent(`${feature}:${PLANS.LUMO}`);
    });

    it.each(['limit', 'skill-sets'] as const)(
        'uses the legacy popup for the %s block when LumoPlans2026 is off',
        (block) => {
            // With the flag off, `useLimitUpgrade` gives no plan.
            render(<SkillLimitModal open block={block} maxActiveSkills={3} upgradePath="checkout" />);
            expect(screen.getByTestId('legacy-upsell')).toBeInTheDocument();
        }
    );
});
