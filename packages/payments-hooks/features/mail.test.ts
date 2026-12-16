import { IcMagicWand } from '@proton/icons/icons/IcMagicWand';
import { PLANS } from '@proton/payments/core/constants';
import type { PlansMap } from '@proton/shared/lib/payments/plan/interface';

import { getMailFeatures } from './mail';

const mockIsEnabled = vi.fn();
vi.mock('@proton/unleash/standaloneClient', () => ({
    getStandaloneUnleashClient: () => ({ isEnabled: mockIsEnabled }),
}));

const getScribePlans = (scribeToLumo: boolean) => {
    mockIsEnabled.mockReturnValue(scribeToLumo);
    const row = getMailFeatures({} as PlansMap).find(({ name }) => name === 'scribe');
    if (!row) {
        throw new Error('scribe feature row not found');
    }
    return row.plans;
};

const scribeDefinition = {
    id: 'proton-scribe',
    text: 'Proton Scribe writing assistant',
    icon: IcMagicWand,
    included: true,
};

const writingAssistantDefinition = {
    ...scribeDefinition,
    text: 'Lumo writing assistant',
};

describe('getMailFeatures — scribe row', () => {
    describe('ScribeToLumo ON', () => {
        it('shows the writing assistant only on plans with full access', () => {
            const includedColumns = Object.entries(getScribePlans(true)).filter(([, definition]) => definition);

            expect(Object.fromEntries(includedColumns)).toEqual({
                [PLANS.BUNDLE_BIZ_2025]: writingAssistantDefinition,
                [PLANS.VISIONARY]: writingAssistantDefinition,
                [PLANS.LUMO]: writingAssistantDefinition,
                [PLANS.LUMO_BUSINESS]: writingAssistantDefinition,
            });
        });
    });

    describe('ScribeToLumo OFF', () => {
        it('shows Scribe on exactly the pre-rebrand columns, and nothing else', () => {
            const includedColumns = Object.entries(getScribePlans(false)).filter(([, definition]) => definition);

            expect(Object.fromEntries(includedColumns)).toEqual({
                [PLANS.FAMILY]: scribeDefinition,
                [PLANS.DUO]: scribeDefinition,
                [PLANS.BUNDLE_BIZ_2025]: scribeDefinition,
                [PLANS.VISIONARY]: scribeDefinition,
            });
        });
    });
});
