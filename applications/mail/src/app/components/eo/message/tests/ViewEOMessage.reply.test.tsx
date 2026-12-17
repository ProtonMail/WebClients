// @vitest-environment jsdom
// jsdom kept: locateBlockquote searches quotes with XPath (XPathResult), which happy-dom lacks
import { screen } from '@testing-library/react';

import { releaseCryptoProxy, setupCryptoProxyForTesting } from '../../../../helpers/tests/crypto';
import { EOClearAll, reply } from '../../../../helpers/tests/eo/helpers';
import type { EOMessageReply } from '../../../../store/eo/eoType';
import { setup } from './ViewEOMessage.test.helpers';

describe('Encrypted Outside message reply', () => {
    beforeAll(async () => {
        await setupCryptoProxyForTesting();
    });

    afterAll(async () => {
        await releaseCryptoProxy();
    });

    afterEach(EOClearAll);

    it('should not be able to click on reply button if max replies has been reached', async () => {
        await setup({ replies: [reply, reply, reply, reply, reply] as EOMessageReply[] });

        const replyButton = await screen.findByTestId('eoreply:button', {}, { timeout: 5000 });
        expect(replyButton).toHaveAttribute('disabled');
    });

    it('should be able to click on reply button if max replies has not been reached', async () => {
        await setup({ replies: [reply, reply, reply, reply] as EOMessageReply[] });

        const replyButton = await screen.findByTestId('eoreply:button', {}, { timeout: 5000 });
        expect(replyButton).not.toHaveAttribute('disabled');
    });
});
