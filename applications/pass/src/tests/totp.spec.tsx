import { itemView, openItem } from '@proton/pass/utils/tests/actions';
import { createTestLogin } from '@proton/pass/utils/tests/fixtures/items';
import { createTestVault } from '@proton/pass/utils/tests/fixtures/shares';

import { renderPrivateApp } from './render';

/** RFC 6238 appendix B: SHA1 secret "12345678901234567890" in base32. At
 * T = 1111111109 the 8-digit reference code is 07081804, so 6 digits give 081804. */
const RFC_6238_SECRET = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
const RFC_6238_TIME = 1_111_111_109_000;
const RFC_6238_CODE = '081 804';

describe('Display a TOTP code', () => {
    const personal = createTestVault({ name: 'Personal' });

    const createTOTPLogin = (name: string, totpUri: string) =>
        createTestLogin({ shareId: personal.shareId, name, email: 'user@example.com', totpUri });

    const bank = createTOTPLogin('Bank', `otpauth://totp/Bank:user@example.com?secret=${RFC_6238_SECRET}&issuer=Bank`);
    const imported = createTOTPLogin('Imported', `OTPAUTH://TOTP/Imported:user@example.com?secret=${RFC_6238_SECRET}`);
    const broken = createTOTPLogin('Broken', `otpauth://totp/Broken?secret=${RFC_6238_SECRET}&period=0`);

    const state = { shares: [personal], items: [bank, imported, broken] };

    /** Only `Date` is faked: rendering and user events keep real timers */
    beforeEach(() => vi.useFakeTimers({ now: RFC_6238_TIME, toFake: ['Date'] }));

    afterEach(() => vi.useRealTimers());

    test('from an otpauth URI', async () => {
        renderPrivateApp({ state });

        await openItem('Bank');
        expect(await itemView().findByText(RFC_6238_CODE)).toBeInTheDocument();
    });

    test('from an uppercase OTPAUTH URI', async () => {
        renderPrivateApp({ state });

        await openItem('Imported');
        expect(await itemView().findByText(RFC_6238_CODE)).toBeInTheDocument();
    });

    test('not from an invalid URI', async () => {
        renderPrivateApp({ state });

        await openItem('Broken');
        expect(await itemView().findByText('2FA token (TOTP)')).toBeInTheDocument();
        expect(itemView().queryByText(/^\d{3} \d{3}$/)).not.toBeInTheDocument();
    });
});
