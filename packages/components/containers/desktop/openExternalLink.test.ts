import { invokeInboxDesktopIPC } from '@proton/desktop/ipcHelpers';
import { CYCLE, PLANS } from '@proton/payments/core/constants';
import { APPS } from '@proton/shared/lib/constants';

import { freeTrialUpgradeClick, upgradeButtonClick } from './openExternalLink';

vi.mock('@proton/desktop/ipcHelpers', () => ({
    invokeInboxDesktopIPC: vi.fn(),
}));

vi.mock('@proton/shared/lib/apps/helper', () => ({
    getAppHref: (path: string) => `https://account.test${path}`,
}));

const getOpenedUrl = () => (vi.mocked(invokeInboxDesktopIPC).mock.lastCall?.[0] as { payload: string }).payload;

describe('upgradeButtonClick', () => {
    it('opens the checkout with the mail prefix from the mail app', () => {
        upgradeButtonClick(CYCLE.YEARLY, PLANS.MAIL, APPS.PROTONMAIL);

        expect(getOpenedUrl()).toBe('https://account.test/mail/checkout/mail2022?step=1&cycle=12');
    });

    it('opens the checkout without a plan when there is none', () => {
        upgradeButtonClick(CYCLE.YEARLY, undefined, APPS.PROTONCALENDAR);

        expect(getOpenedUrl()).toBe('https://account.test/calendar/checkout?step=1&cycle=12');
    });

    it('opens the checkout without a prefix from the generic account settings', () => {
        upgradeButtonClick(CYCLE.YEARLY, PLANS.MAIL, APPS.PROTONACCOUNT);

        expect(getOpenedUrl()).toBe('https://account.test/checkout/mail2022?step=1&cycle=12');
    });
});

describe('freeTrialUpgradeClick', () => {
    it('opens the upgrade page with the mail prefix from the mail app', () => {
        freeTrialUpgradeClick('ref', APPS.PROTONMAIL);

        expect(getOpenedUrl()).toBe('https://account.test/mail/upgrade?ref=ref');
    });
});
