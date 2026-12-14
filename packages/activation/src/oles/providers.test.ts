import { ImportProvider } from '../interface';
import {
    type SupportedProvider,
    getOlesProviderFromMxHosts,
    getProviderFromRouteSlug,
    getProviderRouteSlug,
} from './providers';

describe('getOlesProviderFromMxHosts', () => {
    it.each([
        ['a Google Workspace primary host', ['aspmx.l.google.com'], ImportProvider.GOOGLE],
        ['the newer Google host', ['smtp.google.com'], ImportProvider.GOOGLE],
        ['a legacy googlemail.com host', ['aspmx2.googlemail.com'], ImportProvider.GOOGLE],
        ['a Microsoft 365 tenant host', ['contoso-com.mail.protection.outlook.com'], ImportProvider.OUTLOOK],
        ['a host with a trailing dot and uppercase', ['ASPMX.L.Google.COM.'], ImportProvider.GOOGLE],
        ['Proton hosts mixed with a Google host', ['mail.protonmail.ch', 'aspmx.l.google.com'], ImportProvider.GOOGLE],
        [
            'both providers, keeping the first in record order',
            ['contoso-com.mail.protection.outlook.com', 'aspmx.l.google.com'],
            ImportProvider.OUTLOOK,
        ],
    ])('detects %s', (_, mxHosts, provider) => {
        expect(getOlesProviderFromMxHosts(mxHosts)).toBe(provider);
    });

    it.each([
        ['a look-alike Google domain', ['mx.evilgoogle.com']],
        ['a look-alike Microsoft domain', ['mail.protection.outlook.com.evil.net']],
        ['no MX hosts', []],
        ['Proton hosts only', ['mail.protonmail.ch', 'mailsec.protonmail.ch']],
    ])('detects no provider for %s', (_, mxHosts) => {
        expect(getOlesProviderFromMxHosts(mxHosts)).toBeUndefined();
    });
});

describe('getProviderFromRouteSlug', () => {
    it('resolves "microsoft" to ImportProvider.OUTLOOK', () => {
        expect(getProviderFromRouteSlug('microsoft')).toBe(ImportProvider.OUTLOOK);
    });

    it('resolves "google" to ImportProvider.GOOGLE', () => {
        expect(getProviderFromRouteSlug('google')).toBe(ImportProvider.GOOGLE);
    });

    it('returns undefined for an unknown slug, without falling back to a default provider', () => {
        expect(getProviderFromRouteSlug('yahoo')).toBeUndefined();
        expect(getProviderFromRouteSlug('outlook')).toBeUndefined();
        expect(getProviderFromRouteSlug('')).toBeUndefined();
        expect(getProviderFromRouteSlug('MICROSOFT')).toBeUndefined();
    });
});

describe('getProviderRouteSlug', () => {
    it('maps ImportProvider.OUTLOOK to "microsoft"', () => {
        expect(getProviderRouteSlug(ImportProvider.OUTLOOK)).toBe('microsoft');
    });

    it('maps ImportProvider.GOOGLE to "google"', () => {
        expect(getProviderRouteSlug(ImportProvider.GOOGLE)).toBe('google');
    });

    it('throws instead of silently returning a fallback value for a non-OLES provider', () => {
        // TypeScript already rejects these calls at compile time (getProviderRouteSlug only
        // accepts a SupportedProvider); the cast simulates a caller that bypasses the type
        // system, so we can verify the runtime behaviour is a hard failure, not bad data.
        expect(() => getProviderRouteSlug(ImportProvider.YAHOO as unknown as SupportedProvider)).toThrow();
        expect(() => getProviderRouteSlug(ImportProvider.DEFAULT as unknown as SupportedProvider)).toThrow();
    });
});
