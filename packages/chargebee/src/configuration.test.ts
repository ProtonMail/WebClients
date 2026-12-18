import type { CbIframeConfig } from '../lib/types';
import { getConfiguration, setConfiguration } from './configuration';

const sharedConfig = { publishableKey: 'pk', site: 'site', domain: 'domain', themeType: 'light' as const };

const iframeTypes = ['card', 'paypal', 'saved-card', 'direct-debit', 'apple-pay', 'google-pay', 'ideal'] as const;

it.each(iframeTypes)('should accept the %s iframe type', (type) => {
    setConfiguration({
        ...sharedConfig,
        paymentMethodType: type,
        cssVariables: {},
        translations: {},
    } as CbIframeConfig);

    expect(getConfiguration().paymentMethodType).toBe(type);
});

it.each(['bitcoin', 'toString', undefined, ['card']])(
    'should reject the %s iframe type and keep the previous configuration',
    (type) => {
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
        setConfiguration({ ...sharedConfig, paymentMethodType: 'paypal' });

        setConfiguration({ ...sharedConfig, paymentMethodType: type } as unknown as CbIframeConfig);

        expect(consoleError).toHaveBeenCalledWith('Invalid configuration type', type);
        expect(getConfiguration().paymentMethodType).toBe('paypal');
        consoleError.mockRestore();
    }
);
