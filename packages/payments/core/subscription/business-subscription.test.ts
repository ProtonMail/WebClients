import { buildEntitlementCatalog } from '../../testing/buildEntitlementCatalog';
import { buildSubscription } from '../../testing/buildSubscription';
import { prodCatalogGrantsForTesting } from '../../testing/prodCatalogGrantsForTesting';
import { PLANS } from '../constants';
import { getBusinessSubscription } from './business-subscription';

const catalog = buildEntitlementCatalog(prodCatalogGrantsForTesting);

describe('getBusinessSubscription', () => {
    it('returns the B2B subscription when it is listed after a B2C one', () => {
        const lumo = buildSubscription(PLANS.LUMO, { ID: 'lumo' });
        const mailPro = buildSubscription(PLANS.MAIL_PRO, { ID: 'mail-pro' });

        expect(getBusinessSubscription([lumo, mailPro], catalog)?.ID).toBe('mail-pro');
    });

    it.each([PLANS.MAIL_PRO, PLANS.PASS_PRO, PLANS.LUMO_BUSINESS] as const)('returns the %s subscription', (plan) => {
        const subscription = buildSubscription(plan, { ID: plan });

        expect(getBusinessSubscription([subscription], catalog)?.ID).toBe(plan);
    });

    it.each([PLANS.MAIL, PLANS.BUNDLE, PLANS.FAMILY, PLANS.LUMO] as const)('returns undefined for %s', (plan) => {
        expect(getBusinessSubscription([buildSubscription(plan)], catalog)).toBeUndefined();
    });

    it('returns undefined when there are no readable subscriptions', () => {
        expect(getBusinessSubscription([], catalog)).toBeUndefined();
    });

    it('returns undefined before the catalog is loaded', () => {
        expect(getBusinessSubscription([buildSubscription(PLANS.MAIL_PRO)], undefined)).toBeUndefined();
    });
});
