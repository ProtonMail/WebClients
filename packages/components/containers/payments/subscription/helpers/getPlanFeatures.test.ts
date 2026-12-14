import { PLANS } from '@proton/payments/core/constants';
import { getTestPlansMap } from '@proton/payments/testing/data-plans';

import { getPlanFeatures } from './getPlanFeatures';

describe('getPlanFeatures for Family', () => {
    const family = getTestPlansMap('USD')[PLANS.FAMILY]!;

    const getTexts = (scribeToLumo: boolean) => getPlanFeatures(family, scribeToLumo).map(({ text }) => text);

    it('leaves the writing assistant out with ScribeToLumo on', () => {
        expect(getTexts(true).filter((text) => text.includes('writing assistant'))).toEqual([]);
    });

    it('lists Proton Scribe with ScribeToLumo off', () => {
        expect(getTexts(false)).toContain('Proton Scribe writing assistant');
    });
});
