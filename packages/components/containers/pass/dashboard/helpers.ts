import { PLANS } from '@proton/payments/core/constants';
import type { MaybeFreeSubscription } from '@proton/payments/core/subscription/helpers';
import { isTrial } from '@proton/payments/core/subscription/helpers';
import { isPaidSubscription } from '@proton/payments/core/type-guards';
import { ORGANIZATION_FLAGS } from '@proton/shared/lib/constants';
import { hasBit } from '@proton/shared/lib/helpers/bitset';
import type { Organization } from '@proton/shared/lib/interfaces/Organization';
import { type User, UserType } from '@proton/shared/lib/interfaces/User';
import { Renew } from '@proton/shared/lib/payments/subscription/constants';

/**
 * The Pass Professional trial that Pass B2B signups get without a card: it doesn't renew and has no payment method
 * on file, so the admin still has to choose between subscribing and going back to Pass Basic.
 *
 * Only an external account (no Proton address) with a Pass-only organization (`PASS_ONLY`) can go back to Pass Basic:
 * an existing Proton user who takes the same trial must not.
 */
export const isAutoAssignedPassProfessionalTrial = (
    subscription: MaybeFreeSubscription,
    {
        hasPaymentMethod,
        organization,
        user,
    }: { hasPaymentMethod: boolean; organization: Pick<Organization, 'Flags'> | undefined; user: Pick<User, 'Type'> }
): boolean =>
    isTrial(subscription, PLANS.PASS_BUSINESS) &&
    isPaidSubscription(subscription) &&
    subscription.Renew === Renew.Disabled &&
    !hasPaymentMethod &&
    hasBit(organization?.Flags, ORGANIZATION_FLAGS.PASS_ONLY) &&
    user.Type === UserType.EXTERNAL;
