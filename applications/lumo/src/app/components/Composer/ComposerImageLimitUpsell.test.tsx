import { fireEvent, render, screen } from '@testing-library/react';

import { useLumoPlanOptions } from '../../features/plan/useLumoPlanOptions';
import { useLumoPlan } from '../../hooks/useLumoPlan';
import { useRemainingLimits } from '../../services/usageLimitsStore';
import { ComposerMode } from '../../types';
import { ComposerImageLimitUpsell, getImageLimitUpsellCopy } from './ComposerImageLimitUpsell';

vi.mock('../../hooks/useLumoPlan', () => ({ useLumoPlan: vi.fn() }));
vi.mock('../../features/plan/useLumoPlanOptions', () => ({ useLumoPlanOptions: vi.fn() }));
vi.mock('../../services/usageLimitsStore', () => ({
    isLimitExhausted: (remaining: number | undefined) => remaining === 0,
    useRemainingLimits: vi.fn(),
}));
vi.mock('../../upsells/composed/LumoTierErrorUpsellButtons', () => ({
    default: ({ feature }: { feature?: string }) => <button type="button">{`Upgrade:${feature}`}</button>,
}));

const setup = ({
    images = 0,
    tier = 'plus',
    upgradePlanName = 'Lumo Ultra',
    isGuest = false,
    canShowLumoUpsellFree = false,
}: {
    images?: number;
    tier?: string;
    /** `null`: no plan on sale through the plan cards. */
    upgradePlanName?: string | null;
    isGuest?: boolean;
    canShowLumoUpsellFree?: boolean;
} = {}) => {
    vi.mocked(useRemainingLimits).mockReturnValue({ lite: 10, max: 5, images });
    vi.mocked(useLumoPlan).mockReturnValue({ lumoTier: tier, isGuest, canShowLumoUpsellFree } as ReturnType<
        typeof useLumoPlan
    >);
    vi.mocked(useLumoPlanOptions).mockReturnValue({ upgradePlanName: upgradePlanName ?? undefined } as ReturnType<
        typeof useLumoPlanOptions
    >);
};

beforeEach(() => {
    sessionStorage.clear();
});

describe('getImageLimitUpsellCopy', () => {
    it('names the current plan and the upgrade plan', () => {
        expect(getImageLimitUpsellCopy({ tier: 'plus', upgradePlanName: 'Lumo Ultra' })).toEqual({
            errorTitle: "You've reached your image limit",
            errorMessage: "You've used the image generations included in Lumo Plus. Upgrade to Lumo Ultra for more.",
        });
        expect(getImageLimitUpsellCopy({ tier: 'basic', upgradePlanName: 'Lumo Plus' }).errorMessage).toBe(
            "You've used the image generations included in Lumo Basic. Upgrade to Lumo Plus for more."
        );
    });

    it('says "your plan" for users without a Lumo plan', () => {
        expect(getImageLimitUpsellCopy({ tier: 'free', upgradePlanName: 'Lumo Plus' }).errorMessage).toBe(
            "You've used the image generations included in your plan. Upgrade to Lumo Plus for more."
        );
    });
});

describe('ComposerImageLimitUpsell', () => {
    it('sells the next plan once the images are used up', () => {
        setup();
        render(<ComposerImageLimitUpsell composerMode={ComposerMode.CONVERSATION} />);
        expect(screen.getByText("You've reached your image limit")).toBeInTheDocument();
        expect(screen.getByText(/Upgrade to Lumo Ultra for more/)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Upgrade:composer-image-selector' })).toBeInTheDocument();
    });

    it('is hidden while images are left', () => {
        setup({ images: 3 });
        const { container } = render(<ComposerImageLimitUpsell composerMode={ComposerMode.CONVERSATION} />);
        expect(container).toBeEmptyDOMElement();
    });

    it('shows a plain notice when no plan with more images is on sale', () => {
        setup({ tier: 'ultra', upgradePlanName: null });
        render(<ComposerImageLimitUpsell composerMode={ComposerMode.CONVERSATION} />);
        expect(screen.getByRole('status')).toHaveTextContent("You've reached your image limit");
        expect(screen.queryByRole('button', { name: /Upgrade/ })).not.toBeInTheDocument();
    });

    it('sells Lumo Plus to free users without the Lumo 2026 plans', () => {
        setup({ tier: 'free', upgradePlanName: null, canShowLumoUpsellFree: true });
        render(<ComposerImageLimitUpsell composerMode={ComposerMode.CONVERSATION} />);
        expect(screen.getByText(/Upgrade to Lumo Plus for more/)).toBeInTheDocument();
    });

    it('shows quota feedback to guests when the server reports zero', () => {
        setup({ tier: 'guest', upgradePlanName: null, isGuest: true });
        render(<ComposerImageLimitUpsell composerMode={ComposerMode.CONVERSATION} />);

        expect(screen.getByRole('status')).toHaveTextContent("You've reached your image limit");
        expect(screen.queryByRole('button', { name: /Upgrade/ })).not.toBeInTheDocument();
    });

    it('stays hidden after being dismissed', () => {
        setup();
        const { unmount } = render(<ComposerImageLimitUpsell composerMode={ComposerMode.CONVERSATION} />);
        fireEvent.click(screen.getByTitle('Dismiss'));
        expect(screen.queryByText("You've reached your image limit")).not.toBeInTheDocument();
        unmount();

        render(<ComposerImageLimitUpsell composerMode={ComposerMode.CONVERSATION} />);
        expect(screen.queryByText("You've reached your image limit")).not.toBeInTheDocument();
    });
});
