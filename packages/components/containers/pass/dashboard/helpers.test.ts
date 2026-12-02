import { PLANS } from '@proton/payments/core/constants';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import { buildSubscription } from '@proton/payments/testing/buildSubscription';
import { ORGANIZATION_FLAGS } from '@proton/shared/lib/constants';
import { UserType } from '@proton/shared/lib/interfaces/User';
import { Renew } from '@proton/shared/lib/payments/subscription/constants';

import { isAutoAssignedPassProfessionalTrial } from './helpers';

describe('isAutoAssignedPassProfessionalTrial', () => {
    const autoAssignedTrial: Subscription = {
        ...buildSubscription(PLANS.PASS_BUSINESS),
        IsTrial: true,
        Renew: Renew.Disabled,
    };

    const autoAssigned = {
        hasPaymentMethod: false,
        organization: { Flags: ORGANIZATION_FLAGS.PASS_ONLY },
        user: { Type: UserType.EXTERNAL },
    };

    it('is true for a Pass Professional trial that does not renew, has no payment method, is Pass-only and external', () => {
        expect(isAutoAssignedPassProfessionalTrial(autoAssignedTrial, autoAssigned)).toBe(true);
    });

    it('is false when a payment method is on file', () => {
        expect(
            isAutoAssignedPassProfessionalTrial(autoAssignedTrial, { ...autoAssigned, hasPaymentMethod: true })
        ).toBe(false);
    });

    it('is false when the organization is not Pass-only', () => {
        expect(
            isAutoAssignedPassProfessionalTrial(autoAssignedTrial, {
                ...autoAssigned,
                organization: { Flags: ORGANIZATION_FLAGS.LOYAL },
            })
        ).toBe(false);
    });

    it('is false without an organization', () => {
        expect(
            isAutoAssignedPassProfessionalTrial(autoAssignedTrial, { ...autoAssigned, organization: undefined })
        ).toBe(false);
    });

    it('is false for an account with a Proton address', () => {
        expect(
            isAutoAssignedPassProfessionalTrial(autoAssignedTrial, { ...autoAssigned, user: { Type: UserType.PROTON } })
        ).toBe(false);
    });

    it('is false when the trial renews', () => {
        expect(isAutoAssignedPassProfessionalTrial({ ...autoAssignedTrial, Renew: Renew.Enabled }, autoAssigned)).toBe(
            false
        );
    });

    it('is false for a paid Pass Professional subscription', () => {
        expect(isAutoAssignedPassProfessionalTrial({ ...autoAssignedTrial, IsTrial: false }, autoAssigned)).toBe(false);
    });

    it('is false for a trial of another plan', () => {
        expect(
            isAutoAssignedPassProfessionalTrial(
                { ...buildSubscription(PLANS.MAIL_PRO), IsTrial: true, Renew: Renew.Disabled },
                autoAssigned
            )
        ).toBe(false);
    });

    it('is false without a subscription', () => {
        expect(isAutoAssignedPassProfessionalTrial(undefined, autoAssigned)).toBe(false);
    });
});
