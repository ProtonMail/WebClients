import { invokeInboxDesktopIPC } from '@proton/desktop/ipcHelpers';
import { CYCLE, PLANS } from '@proton/payments/core/constants';

import { upgradeButtonClick } from './openExternalLink';

vi.mock('@proton/desktop/ipcHelpers', () => ({
    invokeInboxDesktopIPC: vi.fn(),
}));

vi.mock('@proton/shared/lib/apps/helper', () => ({
    getAppHref: (path: string) => `https://account.test${path}`,
}));

const getOpenedUrl = () => (vi.mocked(invokeInboxDesktopIPC).mock.lastCall?.[0] as { payload: string }).payload;

describe('upgradeButtonClick', () => {
    it('opens the checkout path of the plan', () => {
        upgradeButtonClick(CYCLE.YEARLY, PLANS.MAIL);

        expect(getOpenedUrl()).toBe('https://account.test/checkout/mail2022?step=1&cycle=12');
    });

    it('opens the checkout without a plan when there is none', () => {
        upgradeButtonClick(CYCLE.YEARLY);

        expect(getOpenedUrl()).toBe('https://account.test/checkout?step=1&cycle=12');
    });
});
