// @vitest-environment jsdom
// jsdom kept: locateBlockquote searches quotes with XPath (XPathResult), which happy-dom lacks
import { screen, waitFor } from '@testing-library/react';

import { releaseCryptoProxy, setupCryptoProxyForTesting } from '../../../../helpers/tests/crypto';
import { EOClearAll } from '../../../../helpers/tests/eo/helpers';
import { setup } from './ViewEOMessage.test.helpers';

describe('Encrypted Outside message banners', () => {
    beforeAll(async () => {
        await setupCryptoProxyForTesting();
    });

    afterAll(async () => {
        await releaseCryptoProxy();
    });

    afterEach(EOClearAll);

    it('should show EO expiration banner', async () => {
        const ExpirationTime = new Date().getTime() / 1000 + 1000;

        await setup({ expirationTime: ExpirationTime });

        const banner = await waitFor(() => screen.findByTestId('expiration-banner'));

        expect(banner.textContent).toMatch(/Expires in/);
    });
});
