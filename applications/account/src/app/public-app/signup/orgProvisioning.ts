import type { FullBillingAddressFlat } from '@proton/payments/core/billing-address/billing-address';
import type { CYCLE } from '@proton/payments/core/constants';
import type { Currency, PlanIDs } from '@proton/payments/core/interface';
import { getApiError } from '@proton/shared/lib/api/helpers/apiErrorHelper';
import { HTTP_STATUS_CODE } from '@proton/shared/lib/constants';
import type { Api } from '@proton/shared/lib/interfaces/Api';
import { getPlanFromPlanIDs, getPlanNameFromIDs } from '@proton/shared/lib/payments/plan/helpers';
import type { PlansMap } from '@proton/shared/lib/payments/plan/interface';

import type { PlanParameters, SignupParameters2 } from '../single-signup-v2/interface';

/**
 * Sales-led organization provisioning.
 *
 * 1. An agent sets up the deal in the Admin Panel, which issues a single-use business signup link with a
 *    `provisioningToken` hash param.
 * 2. The token lookup ({@link resolveProvisioning}) returns the whole deal: organization, admin, billing,
 *    payment terms, and the subscription (cycle, currency, plans with every addon, coupon codes). The deal
 *    only comes from it: the link carries nothing but the token, and any other param is ignored.
 * 3. There is no redeem endpoint: the token goes as `ProvisioningToken` on the regular
 *    `payments/v5/subscription` call, and the backend redeems it in that request.
 * 4. The token also goes on `payments/v5/subscription/check`, so the deal's coupon, a whitelist coupon the
 *    prospect isn't on yet, is priced on the estimate.
 */

// TYPES

export enum ProvisioningPaymentMethod {
    BankTransfer = 'BankTransfer',
    Card = 'Card',
}

/** The token lookup response. */
export interface SignupProvisioning {
    OrganizationName: string;
    AdminDisplayName: string;
    AdminEmail: string;
    BillingAddress: FullBillingAddressFlat;
    InvoiceEmail: string;
    Taxable: boolean;
    PaymentMethod: ProvisioningPaymentMethod;
    /** Net payment terms in days. 0 means due on receipt. */
    PaymentTermsDays: number;
    /* The deal's subscription, named as in the subscription requests. */
    Cycle: CYCLE;
    Currency: Currency;
    /** Base plan and every addon, e.g. `{ passbiz2024: 1, '1member-passbiz2024': 4, '1msp-passbiz2024': 1 }`. */
    Plans: PlanIDs;
    /** Empty without coupon. */
    Codes: string[];
}

// LINK

/** Reads the provisioning token from the link's hash, e.g. `/mail/signup/business#provisioningToken=…`. */
export const getProvisioningToken = (hash: string) =>
    new URLSearchParams(hash.slice(1)).get('provisioningToken') || undefined;

// TOKEN LOOKUP

/** Thrown when the link is unknown, expired, revoked or already redeemed. */
export class InvalidProvisioningLinkError extends Error {
    constructor() {
        super('Invalid provisioning link');
        this.name = 'InvalidProvisioningLinkError';
    }
}

/** Statuses the lookup returns for an unusable link. */
const INVALID_LINK_STATUSES = new Set<number>([HTTP_STATUS_CODE.NOT_FOUND, HTTP_STATUS_CODE.UNPROCESSABLE_ENTITY]);

/** Unauthenticated, as the prospect has no account yet. */
const queryResolveProvisioning = (token: string) => ({
    method: 'get',
    // The token comes from the URL, so it is encoded to stay a single path segment.
    url: `core/v4/org-provisioning/${encodeURIComponent(token)}`,
});

/**
 * Fetches the deal behind a provisioning token.
 * @throws {InvalidProvisioningLinkError} when the link can no longer be used.
 * @throws the original API error for any other failure.
 */
export const resolveProvisioning = async (api: Api, token: string): Promise<SignupProvisioning> => {
    try {
        const { Provisioning } = await api<{ Provisioning: SignupProvisioning }>(queryResolveProvisioning(token));
        return Provisioning;
    } catch (error) {
        const { status } = getApiError(error);
        if (status !== undefined && INVALID_LINK_STATUSES.has(status)) {
            throw new InvalidProvisioningLinkError();
        }
        throw error;
    }
};

// DEAL ASSEMBLY

/**
 * The deal's subscription as signup params: a provisioned signup prices and subscribes exactly what was
 * negotiated.
 */
export const getProvisionedSignupParameters = ({
    Plans,
    Cycle,
    Currency,
    Codes,
}: SignupProvisioning): Pick<SignupParameters2, 'preSelectedPlan' | 'cycle' | 'currency' | 'coupon'> => ({
    preSelectedPlan: getPlanNameFromIDs(Plans),
    cycle: Cycle,
    currency: Currency,
    coupon: Codes[0],
});

/**
 * Splits the billing address into the `billingAddress` and `vatNumber` the check and subscription calls take.
 * The backend only redeems the token when both match its record, so they override the payment form.
 */
const getProvisionedBillingDetails = ({ BillingAddress }: SignupProvisioning) => {
    const { VatId, ...billingAddress } = BillingAddress;

    return {
        billingAddress: {
            ...billingAddress,
            // Payments rejects a blank State or ZipCode and expects null instead. Records created before the
            // Admin Panel sent null still carry blanks.
            State: billingAddress.State || null,
            ZipCode: billingAddress.ZipCode || null,
        },
        vatNumber: VatId || undefined,
    };
};

/**
 * Everything a provisioned signup needs, computed once. Its presence makes the signup read-only: the
 * prospect only sets a password, plus card details when paying by card.
 */
export interface ProvisionedDeal {
    /** Sent as `ProvisioningToken` on the check, to price the deal's coupon, and on the subscription call to redeem the link. */
    token: string;
    /** The lookup as is. */
    details: SignupProvisioning;
    /** Ready for the payments check and subscription calls. */
    billingAddress: ReturnType<typeof getProvisionedBillingDetails>['billingAddress'];
    vatNumber: string | undefined;
    isBankTransfer: boolean;
    /** Priced and subscribed as is. */
    planIDs: PlanIDs;
}

export const getProvisionedDeal = ({
    token,
    provisioning,
}: {
    token: string;
    provisioning: SignupProvisioning;
}): ProvisionedDeal => {
    const { billingAddress, vatNumber } = getProvisionedBillingDetails(provisioning);

    return {
        token,
        details: provisioning,
        billingAddress,
        vatNumber,
        isBankTransfer: provisioning.PaymentMethod === ProvisioningPaymentMethod.BankTransfer,
        planIDs: provisioning.Plans,
    };
};

/** The plan the signup prices and subscribes: the deal's, never one built from the link. */
export const getProvisionedPlanParameters = (deal: ProvisionedDeal, plansMap: PlansMap): PlanParameters => {
    const plan = getPlanFromPlanIDs(plansMap, deal.planIDs);
    if (!plan) {
        throw new Error('The base plan of the provisioned deal is not in the plan catalogue');
    }

    return { defined: true, planIDs: deal.planIDs, plan };
};
