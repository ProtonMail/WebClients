import * as memberModule from '@proton/account/member';
import * as organizationModule from '@proton/account/organization';
import * as checkoutModule from '@proton/payments/core/checkout';
import { CYCLE, PLANS, PLAN_TYPES } from '@proton/payments/core/constants';
import type { Currency, PaymentsApi } from '@proton/payments/core/interface';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import { SelectedPlan } from '@proton/payments/core/subscription/selected-plan';
import { LUMO_SHORT_APP_NAME } from '@proton/shared/lib/constants';
import * as organizationHelperModule from '@proton/shared/lib/organization/helper';
import type { Plan } from '@proton/shared/lib/payments/plan/interface';

import * as assistantUpsellConfigModule from '../../../../hooks/assistant/assistantUpsellConfig';
import * as composerAssistantUpsellModalHelpersModule from '../../modals/ComposerAssistantUpsellModal.helpers';
import { UpsellModalComposerAssistantSubmitButton } from '../components/UpsellModalSubmitButtons';
import { getUpsellModalComposerAssistantConfig } from './getUpsellModalComposerAssistantConfig';

vi.mock('@proton/payments/core/checkout');
vi.mock('@proton/payments/core/subscription/selected-plan', () => ({
    SelectedPlan: { createFromSubscription: vi.fn() },
}));
vi.mock('@proton/account/organization');
vi.mock('@proton/account/member');
vi.mock('../../modals/ComposerAssistantUpsellModal.helpers');
vi.mock('@proton/shared/lib/organization/helper');
vi.mock('../../../../hooks/assistant/assistantUpsellConfig');
const fakeDispatch = (result: unknown) => Promise.resolve(result);

const subscriptionWith = (plan: PLANS, override: Partial<Subscription>) =>
    ({ Plans: [{ Name: plan, Type: PLAN_TYPES.PLAN, Quantity: 1 }], ...override }) as Subscription;

const organisationThunkMock = vi.fn();
const memberThunkMock = vi.fn();
const getIsB2CUserAbleToRunScribeMock = vi.fn();
const getIsOrganizationUserMock = vi.fn();
const getIsSuperAdminMock = vi.fn();

// @ts-expect-error - mock
const paymentsApiMock: PaymentsApi = {
    checkSubscription: vi.fn(),
};

const getAssistantUpsellConfigPlanAndCycleMock = vi.fn();

const NON_MAIN_CURRENCY_MOCK_AMOUNT = 20 * 12;
const NON_MAIN_CURRENCY_MOCK_AMOUNT_WITHOUT_DISCOUNT = 30 * 12;

const PROTON_DUO_YEARLY_PRICE = 100;
const PROTON_LUMO_YEARLY_PRICE = 60;

async function setupTest(
    currency: Currency,
    userType: 'B2C' | 'B2B',
    isOrgAdmin?: boolean,
    scribeToLumo = false,
    subscriptions: Subscription[] = [subscriptionWith(PLANS.MAIL_PRO, { ID: 'mail-pro' })]
) {
    vi.spyOn(organizationModule, 'organizationThunk').mockImplementation(organisationThunkMock);
    vi.spyOn(memberModule, 'memberThunk').mockImplementation(memberThunkMock);

    getIsB2CUserAbleToRunScribeMock.mockReturnValue(userType === 'B2C');
    vi.spyOn(composerAssistantUpsellModalHelpersModule, 'getIsB2CUserAbleToRunScribe').mockImplementation(
        getIsB2CUserAbleToRunScribeMock
    );

    getIsOrganizationUserMock.mockReturnValue(userType === 'B2B');
    vi.spyOn(organizationHelperModule, 'isOrganization').mockImplementation(getIsOrganizationUserMock);

    getIsSuperAdminMock.mockReturnValue(userType === 'B2B' && isOrgAdmin);
    vi.spyOn(organizationHelperModule, 'isSuperAdmin').mockImplementation(getIsSuperAdminMock);

    getAssistantUpsellConfigPlanAndCycleMock.mockReturnValue(
        ['B2C', 'B2B'].includes(userType)
            ? {
                  planIDs: 'FAKE_PLAN_IDS',
                  cycle: 'FAKE_CYCLE',
                  minimumCycle: 'FAKE_MINIMUM_CYCLE',
                  maximumCycle: 'FAKE_MAXIMUM_CYCLE',
              }
            : undefined
    );
    vi.spyOn(assistantUpsellConfigModule, 'getAssistantUpsellConfigPlanAndCycle').mockImplementation(
        getAssistantUpsellConfigPlanAndCycleMock
    );

    // @ts-expect-error - mock of paymentApi call
    paymentsApiMock.checkSubscription.mockResolvedValue({
        AmountDue: NON_MAIN_CURRENCY_MOCK_AMOUNT,
    });
    // @ts-expect-error - mock of checkout call
    vi.spyOn(checkoutModule, 'getCheckoutUi').mockReturnValue({
        withDiscountPerCycle: NON_MAIN_CURRENCY_MOCK_AMOUNT,
        withoutDiscountPerCycle: NON_MAIN_CURRENCY_MOCK_AMOUNT_WITHOUT_DISCOUNT,
    });

    const config = await getUpsellModalComposerAssistantConfig({
        // @ts-expect-error - fakeDispatch is a mock
        dispatch: fakeDispatch,
        // @ts-expect-error - fake user for test purposes
        user: { isAdmin: !!isOrgAdmin },
        currency,
        getFlag: (flag) => flag === 'ScribeToLumo' && scribeToLumo,
        subscriptions,
        paymentsApi: paymentsApiMock,
        plans: [
            {
                ID: PLANS.DUO,
                Type: PLAN_TYPES.PLAN,
                Name: PLANS.DUO,
                Currency: 'USD',
                Amount: 10,
                Pricing: {
                    [CYCLE.MONTHLY]: 10,
                    [CYCLE.YEARLY]: PROTON_DUO_YEARLY_PRICE,
                    [CYCLE.TWO_YEARS]: 150,
                },
            } as unknown as Plan,
            {
                ID: PLANS.LUMO,
                Type: PLAN_TYPES.PLAN,
                Name: PLANS.LUMO,
                Currency: 'USD',
                Amount: 6,
                Pricing: {
                    [CYCLE.MONTHLY]: 6,
                    [CYCLE.YEARLY]: PROTON_LUMO_YEARLY_PRICE,
                    [CYCLE.TWO_YEARS]: 90,
                },
            } as unknown as Plan,
        ],
    });

    return {
        config,
        organisationThunkMock,
        memberThunkMock,
        getIsB2CUserAbleToRunScribeMock,
        getIsOrganizationUserMock,
        getIsSuperAdminMock,
    };
}

describe('getUpsellModalComposerAssistantConfig', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    describe('B2C users - ScribeToLumo flag OFF', () => {
        it('B2C users - When main currency it should upsell Duo', async () => {
            const { config } = await setupTest('USD', 'B2C');

            // Check that the organization and member thunks are called once
            expect(organisationThunkMock).toHaveBeenCalledTimes(1);
            expect(memberThunkMock).toHaveBeenCalledTimes(1);
            expect(getIsB2CUserAbleToRunScribeMock).toHaveBeenCalledTimes(1);
            expect(getIsOrganizationUserMock).toHaveBeenCalledTimes(1);
            // Should not be reached
            expect(getIsSuperAdminMock).toHaveBeenCalledTimes(0);

            expect(config).toHaveProperty('planIDs', { [PLANS.DUO]: 1 });
            expect(config).toHaveProperty('cycle', CYCLE.YEARLY);
            expect(config).toHaveProperty('submitText', 'Get the writing assistant');

            const footerText = config.footerText as any;
            expect(footerText).not.toBeNull();
            expect(footerText[1].props.currency).toBe('USD');
            expect(footerText[1].props.children).toBe(PROTON_DUO_YEARLY_PRICE / 12);
        });

        it('B2C users - When non main currency it should upsell Duo', async () => {
            const { config } = await setupTest('BRL', 'B2C');

            // Check that the organization and member thunks are called once
            expect(organisationThunkMock).toHaveBeenCalledTimes(1);
            expect(memberThunkMock).toHaveBeenCalledTimes(1);
            expect(getIsB2CUserAbleToRunScribeMock).toHaveBeenCalledTimes(1);
            expect(getIsOrganizationUserMock).toHaveBeenCalledTimes(1);
            // Should not be reached
            expect(getIsSuperAdminMock).toHaveBeenCalledTimes(0);

            expect(config).toHaveProperty('planIDs', { [PLANS.DUO]: 1 });
            expect(config).toHaveProperty('cycle', CYCLE.YEARLY);
            expect(config).toHaveProperty('submitText', 'Get the writing assistant');

            const footerText = config.footerText as any;
            expect(footerText).not.toBeNull();
            expect(footerText[1].props.currency).toBe('BRL');
            // The second pricing displayed in the footer text is the regular price, not the coupon price
            expect(footerText[1].props.children).toBe(NON_MAIN_CURRENCY_MOCK_AMOUNT_WITHOUT_DISCOUNT / 12);
        });
    });

    describe('B2C users - ScribeToLumo flag ON', () => {
        it('B2C users - When main currency it should upsell Lumo', async () => {
            const { config } = await setupTest('USD', 'B2C', false, true);

            expect(config).toHaveProperty('planIDs', { [PLANS.LUMO]: 1 });
            expect(config).toHaveProperty('cycle', CYCLE.YEARLY);
            expect(config).toHaveProperty('submitText', `Get ${LUMO_SHORT_APP_NAME}`);

            const footerText = config.footerText as any;
            expect(footerText).not.toBeNull();
            expect(footerText[1].props.currency).toBe('USD');
            expect(footerText[1].props.children).toBe(PROTON_LUMO_YEARLY_PRICE / 12);
        });

        it('B2C users - When non main currency it should upsell Lumo', async () => {
            const { config } = await setupTest('BRL', 'B2C', false, true);

            expect(config).toHaveProperty('planIDs', { [PLANS.LUMO]: 1 });
            expect(config).toHaveProperty('cycle', CYCLE.YEARLY);
            expect(config).toHaveProperty('submitText', `Get ${LUMO_SHORT_APP_NAME}`);

            const footerText = config.footerText as any;
            expect(footerText).not.toBeNull();
            expect(footerText[1].props.currency).toBe('BRL');
            expect(footerText[1].props.children).toBe(NON_MAIN_CURRENCY_MOCK_AMOUNT_WITHOUT_DISCOUNT / 12);
        });
    });

    describe('B2B org users', () => {
        it('B2B org users - When main currency it should return correct config', async () => {
            const { config } = await setupTest('USD', 'B2B');

            // Check that the organization and member thunks are called once
            expect(organisationThunkMock).toHaveBeenCalledTimes(1);
            expect(memberThunkMock).toHaveBeenCalledTimes(1);
            expect(getIsB2CUserAbleToRunScribeMock).toHaveBeenCalledTimes(1);
            expect(getIsOrganizationUserMock).toHaveBeenCalledTimes(1);
            // Should not be reached
            expect(getIsSuperAdminMock).toHaveBeenCalledTimes(1);

            expect(config).toHaveProperty('planIDs', 'FAKE_PLAN_IDS');
            expect(config).toHaveProperty('cycle', 'FAKE_CYCLE');
            expect(config.configOverride).toBeDefined();
            // Should be react component
            expect(typeof config.submitText).toBe('function');
            expect(config.submitText).toBe(UpsellModalComposerAssistantSubmitButton);

            // Should be react component
            expect(config.footerText).toBeNull();
        });

        it('B2B org users - When non main currency it should return correct config', async () => {
            const { config } = await setupTest('BRL', 'B2B');

            // Check that the organization and member thunks are called once
            expect(organisationThunkMock).toHaveBeenCalledTimes(1);
            expect(memberThunkMock).toHaveBeenCalledTimes(1);
            expect(getIsB2CUserAbleToRunScribeMock).toHaveBeenCalledTimes(1);
            expect(getIsOrganizationUserMock).toHaveBeenCalledTimes(1);
            // Should not be reached
            expect(getIsSuperAdminMock).toHaveBeenCalledTimes(1);

            expect(config).toHaveProperty('planIDs', 'FAKE_PLAN_IDS');
            expect(config).toHaveProperty('cycle', 'FAKE_CYCLE');
            expect(config.configOverride).toBeDefined();
            // Should be react component
            expect(typeof config.submitText).toBe('function');
            expect(config.submitText).toBe(UpsellModalComposerAssistantSubmitButton);

            // Should be react component
            expect(config.footerText).toBeNull();
        });
    });

    describe('B2B org admin users', () => {
        it('B2B org admin users - flag OFF returns "Get the writing assistant"', async () => {
            const { config } = await setupTest('USD', 'B2B', true);

            // Check that the organization and member thunks are called once
            expect(organisationThunkMock).toHaveBeenCalledTimes(1);
            expect(memberThunkMock).toHaveBeenCalledTimes(1);
            expect(getIsB2CUserAbleToRunScribeMock).toHaveBeenCalledTimes(1);
            expect(getIsOrganizationUserMock).toHaveBeenCalledTimes(1);
            // Should not be reached
            expect(getIsSuperAdminMock).toHaveBeenCalledTimes(1);

            expect(config).toHaveProperty('planIDs', 'FAKE_PLAN_IDS');
            expect(config).toHaveProperty('cycle', 'FAKE_CYCLE');
            expect(config.configOverride).toBeDefined();
            expect(config.submitText).toBe('Get the writing assistant');

            // Should be react component
            expect(config.footerText).toBeNull();
        });

        it('B2B org admin users - flag ON returns "Get Lumo"', async () => {
            const { config } = await setupTest('USD', 'B2B', true, true);

            expect(config).toHaveProperty('planIDs', 'FAKE_PLAN_IDS');
            expect(config).toHaveProperty('cycle', 'FAKE_CYCLE');
            expect(config.configOverride).toBeDefined();
            expect(config.submitText).toBe(`Get ${LUMO_SHORT_APP_NAME}`);

            // Should be react component
            expect(config.footerText).toBeNull();
        });
    });

    describe('Subscription the add-on is added to', () => {
        it('starts from the upcoming subscription of the only subscription', async () => {
            const upcoming = subscriptionWith(PLANS.MAIL_PRO, { ID: 'upcoming' });
            const mailPro = subscriptionWith(PLANS.MAIL_PRO, { ID: 'mail-pro', UpcomingSubscription: upcoming });

            await setupTest('USD', 'B2B', true, false, [mailPro]);

            expect(SelectedPlan.createFromSubscription).toHaveBeenCalledTimes(1);
            expect(vi.mocked(SelectedPlan.createFromSubscription).mock.calls[0][0]).toBe(upcoming);
        });

        it('starts from the subscription whose plan supports the Lumo add-on', async () => {
            const lumoPlus = subscriptionWith(PLANS.LUMO, { ID: 'lumo-plus' });
            const drivePlus1TB = subscriptionWith(PLANS.DRIVE_1TB, { ID: 'drive-plus-1tb' });

            await setupTest('USD', 'B2B', true, true, [lumoPlus, drivePlus1TB]);

            expect(vi.mocked(SelectedPlan.createFromSubscription).mock.calls[0][0]).toBe(drivePlus1TB);
        });

        it('finds no upsell config when no plan supports the Scribe add-on', async () => {
            const lumoPlus = subscriptionWith(PLANS.LUMO, { ID: 'lumo-plus' });
            const drivePlus1TB = subscriptionWith(PLANS.DRIVE_1TB, { ID: 'drive-plus-1tb' });

            await expect(setupTest('USD', 'B2B', true, false, [lumoPlus, drivePlus1TB])).rejects.toThrow(
                'No upsell config found'
            );
            expect(SelectedPlan.createFromSubscription).not.toHaveBeenCalled();
        });

        it('passes every subscription to the B2C check', async () => {
            const lumoPlus = subscriptionWith(PLANS.LUMO, { ID: 'lumo-plus' });
            const mailPlus = subscriptionWith(PLANS.MAIL, { ID: 'mail-plus' });

            await setupTest('USD', 'B2C', false, false, [lumoPlus, mailPlus]);

            expect(getIsB2CUserAbleToRunScribeMock.mock.calls[0][0]).toEqual([lumoPlus, mailPlus]);
        });
    });

    it('Should throw an error if no config is found', async () => {
        let hasThrown = false;
        try {
            // @ts-expect-error - fake currency for test purposes
            await setupTest('AAA', 'BBB');
        } catch (error) {
            hasThrown = true;
        }

        expect(hasThrown).toBe(true);
    });
});
