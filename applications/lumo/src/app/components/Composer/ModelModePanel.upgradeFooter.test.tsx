import { render, screen } from '@testing-library/react';

import { shouldShowModelPickerUpgrade } from './ModelModeDropdown';
import { ModelModePanel, buildModelModeOptions, getResponseModeOptions } from './ModelModePanel';

let isLumoPlans2026 = true;

vi.mock('@proton/unleash/useFlag', () => ({ useFlag: () => isLumoPlans2026 }));
vi.mock('../../upsells/primitives/BasicUpgradeButton', () => ({
    default: () => <button type="button">Upgrade</button>,
}));
vi.mock('../../util/telemetry', () => ({ sendUpgradeButtonClickedEvent: vi.fn() }));

const renderPanel = (props: { upgradePlanName?: string; showUpgradeFooter?: boolean }) => {
    return render(
        <ModelModePanel
            layout="dropdown"
            modelOptions={buildModelModeOptions({ lite: 0, max: 0 }, true, false)}
            responseModeOptions={getResponseModeOptions()}
            selectedModelTier="lumo-lite"
            responseMode="fast"
            showUpgradeFooter={props.showUpgradeFooter ?? true}
            upgradePlanName={props.upgradePlanName}
            onSelectModel={vi.fn()}
            onSelectResponseMode={vi.fn()}
        />
    );
};

describe('shouldShowModelPickerUpgrade', () => {
    it('shows for users without a Lumo seat', () => {
        expect(
            shouldShowModelPickerUpgrade({
                hasLumoPlus: false,
                upgradePlanName: undefined,
                hasUpgradeTarget: true,
                anyModelRanOut: false,
            })
        ).toBe(true);
    });

    it('shows for users without a Lumo seat at the limit too', () => {
        expect(
            shouldShowModelPickerUpgrade({
                hasLumoPlus: false,
                upgradePlanName: undefined,
                hasUpgradeTarget: true,
                anyModelRanOut: true,
            })
        ).toBe(true);
    });

    it('shows for paid users with a higher plan to buy only once a model has run out', () => {
        expect(
            shouldShowModelPickerUpgrade({
                hasLumoPlus: true,
                upgradePlanName: 'Lumo Ultra',
                hasUpgradeTarget: true,
                anyModelRanOut: true,
            })
        ).toBe(true);
        expect(
            shouldShowModelPickerUpgrade({
                hasLumoPlus: true,
                upgradePlanName: 'Lumo Ultra',
                hasUpgradeTarget: true,
                anyModelRanOut: false,
            })
        ).toBe(false);
    });

    it('hides for paid users with nothing to buy, and without an upgrade target', () => {
        expect(
            shouldShowModelPickerUpgrade({
                hasLumoPlus: true,
                upgradePlanName: undefined,
                hasUpgradeTarget: true,
                anyModelRanOut: true,
            })
        ).toBe(false);
        expect(
            shouldShowModelPickerUpgrade({
                hasLumoPlus: false,
                upgradePlanName: undefined,
                hasUpgradeTarget: false,
                anyModelRanOut: false,
            })
        ).toBe(false);
    });
});

describe('ModelModePanel upgrade footer', () => {
    beforeEach(() => {
        isLumoPlans2026 = true;
    });

    it('stays visible when every model has run out', () => {
        renderPanel({});

        expect(screen.getAllByText('Ran out').length).toBeGreaterThan(0);
        expect(screen.getByText(/Upgrade for higher chat limits/)).toBeTruthy();
    });

    it('names the higher plan for a paid user', () => {
        renderPanel({ upgradePlanName: 'Lumo Ultra' });

        expect(screen.getByText('Upgrade to Lumo Ultra for more messages.')).toBeTruthy();
    });

    it('keeps the old copy with LumoPlans2026 off', () => {
        isLumoPlans2026 = false;
        renderPanel({});

        expect(screen.getByText(/Upgrade for unlimited chats/)).toBeTruthy();
    });
});
