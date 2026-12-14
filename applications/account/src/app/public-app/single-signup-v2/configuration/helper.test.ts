import { MailFeatureFlag } from '@proton/unleash/Flags';

import { getFamilyDuoBenefits } from './helper';

const mockIsEnabled = vi.fn();
vi.mock('@proton/unleash/standaloneClient', () => ({
    getStandaloneUnleashClient: () => ({ isEnabled: mockIsEnabled }),
}));

const getScribeBenefits = (scribeToLumo: boolean) => {
    mockIsEnabled.mockImplementation((flag: string) => flag === MailFeatureFlag.ScribeToLumo && scribeToLumo);
    return getFamilyDuoBenefits().filter(({ id }) => id === 'scribe-benefit');
};

describe('getFamilyDuoBenefits', () => {
    it('drops the writing assistant with ScribeToLumo on', () => {
        expect(getScribeBenefits(true)).toEqual([]);
    });

    it('lists Proton Scribe with ScribeToLumo off', () => {
        expect(getScribeBenefits(false)).toMatchObject([{ text: 'Proton Scribe writing assistant' }]);
    });
});
