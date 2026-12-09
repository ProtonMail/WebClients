import { ADDON_NAMES, CYCLE, PLANS } from '@proton/payments/core/constants';
import { createMockModel } from '@proton/payments/testing/signup';

import { SignupMode } from '../single-signup-v2/interface';
import { getSignupParameters } from '../single-signup-v2/signupParameters';
import type { SignupProvisioning } from './orgProvisioning';
import {
    InvalidProvisioningLinkError,
    ProvisioningPaymentMethod,
    getProvisionedDeal,
    getProvisionedPlanParameters,
    getProvisionedSignupParameters,
    resolveProvisioning,
} from './orgProvisioning';

const TOKEN = 'a'.repeat(48);

const provisioning: SignupProvisioning = {
    OrganizationName: 'NewCo AG',
    AdminDisplayName: 'Aleksa',
    AdminEmail: 'aleksa@newco.example',
    BillingAddress: { CountryCode: 'CH', State: null, ZipCode: '1228', City: 'Plan-les-Ouates' },
    InvoiceEmail: '',
    Taxable: true,
    PaymentMethod: ProvisioningPaymentMethod.BankTransfer,
    PaymentTermsDays: 30,
    Cycle: CYCLE.YEARLY,
    Currency: 'CHF',
    Plans: { [PLANS.BUNDLE_PRO_2024]: 1 },
    Codes: [],
};

const HASH = `#provisioningToken=${TOKEN}`;

const getParameters = (search: string, hash = HASH, partner?: 'porkbun', pathname = '/mail/signup/business') =>
    getSignupParameters({
        visionarySignupEnabled: false,
        location: { pathname, search, state: {}, hash },
        partner,
    });

describe('provisioning signup link', () => {
    it('turns the token into a provisioning invite on a fresh session', () => {
        const parameters = getParameters('?plan=bundlepro2024&coupon=HINT');

        expect(parameters.invite).toEqual({ type: 'provisioning', data: { token: TOKEN } });
        expect(parameters.mode).toBe(SignupMode.Invite);
        expect(parameters.localID).toBe(-1);
        expect(parameters.noPromo).toBe(true);
    });

    it('drops the offer and trial of the link, which the lookup does not override', () => {
        expect(getParameters('?offer=black-friday&trial=true')).toMatchObject({ offer: undefined, trial: false });
    });

    it('leaves the porkbun token alone', () => {
        const parameters = getParameters(`?token=${TOKEN}`, HASH, 'porkbun');

        expect(parameters.invite?.type).not.toBe('provisioning');
    });

    it('is a regular signup without a token', () => {
        expect(getParameters('?plan=bundlepro2024', '').invite).toBeUndefined();
    });

    it('ignores a generic token query param', () => {
        expect(getParameters(`?token=${TOKEN}&plan=bundlepro2024`, '').invite).toBeUndefined();
    });
});

describe('resolveProvisioning', () => {
    it('returns the negotiated configuration', async () => {
        const api = vi.fn().mockResolvedValue({ Provisioning: provisioning });

        await expect(resolveProvisioning(api, TOKEN)).resolves.toBe(provisioning);
        expect(api).toHaveBeenCalledWith(
            expect.objectContaining({ method: 'get', url: expect.stringContaining(TOKEN) })
        );
    });

    it('keeps a crafted token inside the lookup path', async () => {
        const api = vi.fn().mockResolvedValue({ Provisioning: provisioning });

        await resolveProvisioning(api, '../../some/endpoint?x=');

        expect(api).toHaveBeenCalledWith(
            expect.objectContaining({ url: 'core/v4/org-provisioning/..%2F..%2Fsome%2Fendpoint%3Fx%3D' })
        );
    });

    it.each([404, 422])('reports an unusable link on %s', async (status) => {
        const api = vi.fn().mockRejectedValue({ status, data: { Code: 2501, Error: 'Not found' } });

        await expect(resolveProvisioning(api, TOKEN)).rejects.toBeInstanceOf(InvalidProvisioningLinkError);
    });

    it('passes other failures through, so they are not shown as an expired link', async () => {
        const api = vi.fn().mockRejectedValue({ status: 500 });

        await expect(resolveProvisioning(api, TOKEN)).rejects.not.toBeInstanceOf(InvalidProvisioningLinkError);
    });
});

describe('getProvisionedDeal', () => {
    it('takes the whole deal from the lookup', () => {
        const { details } = getProvisionedDeal({
            token: TOKEN,
            provisioning: { ...provisioning, BillingAddress: { ...provisioning.BillingAddress, VatId: 'CHE-STORED' } },
        });

        expect(details).toMatchObject({
            OrganizationName: 'NewCo AG',
            BillingAddress: { CountryCode: 'CH', ZipCode: '1228', City: 'Plan-les-Ouates', VatId: 'CHE-STORED' },
            PaymentMethod: ProvisioningPaymentMethod.BankTransfer,
            PaymentTermsDays: 30,
        });
    });

    it('splits the billing address for the payment calls', () => {
        const deal = getProvisionedDeal({
            token: TOKEN,
            provisioning: {
                ...provisioning,
                BillingAddress: { ...provisioning.BillingAddress, ZipCode: '', VatId: 'CHE123' },
            },
        });

        expect(deal).toMatchObject({
            token: TOKEN,
            // Payments takes null for an absent postal code; the VAT id travels on its own.
            billingAddress: { CountryCode: 'CH', ZipCode: null },
            vatNumber: 'CHE123',
            isBankTransfer: true,
        });
        expect(deal.billingAddress).not.toHaveProperty('VatId');
    });

    it('is not a bank transfer deal when paid by card', () => {
        const deal = getProvisionedDeal({
            token: TOKEN,
            provisioning: { ...provisioning, PaymentMethod: ProvisioningPaymentMethod.Card },
        });

        expect(deal.isBankTransfer).toBe(false);
    });
});

describe('the plan of the deal', () => {
    const Plans = {
        [PLANS.PASS_BUSINESS]: 1,
        [ADDON_NAMES.MEMBER_PASS_BUSINESS]: 2,
        [ADDON_NAMES.MSP_PASS_BUSINESS]: 1,
    };
    const deal = getProvisionedDeal({ token: TOKEN, provisioning: { ...provisioning, Plans } });

    it('is the plan of the lookup, MSP addons included', () => {
        expect(deal.planIDs).toEqual(Plans);
    });

    it('is priced and subscribed as is, with its base plan', () => {
        const plansMap = createMockModel().plansMap;

        expect(getProvisionedPlanParameters(deal, plansMap)).toEqual({
            defined: true,
            planIDs: Plans,
            plan: plansMap[PLANS.PASS_BUSINESS],
        });
    });

    it('fails when its base plan is not in the catalogue', () => {
        expect(() => getProvisionedPlanParameters(deal, {})).toThrow();
    });
});

describe('getProvisionedSignupParameters', () => {
    const subscription = {
        Cycle: CYCLE.YEARLY,
        Currency: 'USD' as const,
        Plans: { [PLANS.PASS_BUSINESS]: 1, [ADDON_NAMES.MSP_PASS_BUSINESS]: 1 },
        Codes: ['SALES20'],
    };

    it("takes the deal's subscription from the lookup", () => {
        expect(getProvisionedSignupParameters({ ...provisioning, ...subscription })).toEqual({
            preSelectedPlan: PLANS.PASS_BUSINESS,
            cycle: CYCLE.YEARLY,
            currency: 'USD',
            coupon: 'SALES20',
        });
    });

    it('has no coupon for a deal without one', () => {
        const parameters = getProvisionedSignupParameters({ ...provisioning, ...subscription, Codes: [] });

        expect(parameters).toHaveProperty('coupon', undefined);
    });
});
