import { ForkType } from '@proton/shared/lib/authentication/fork/constants';
import { APPS } from '@proton/shared/lib/constants';

import { getExtensionForkOptions, requestFork } from './fork-request';

describe('fork-request', () => {
    describe('requestFork', () => {
        test('should add the fork challenge to the authorize URL', () => {
            const { url } = requestFork({ app: APPS.PROTONPASS, forkChallenge: 'challenge' });
            expect(new URL(url).searchParams.get('forkChallenge')).toEqual('challenge');
        });

        test('should omit the fork challenge when not provided', () => {
            const { url } = requestFork({ app: APPS.PROTONPASS });
            expect(new URL(url).searchParams.has('forkChallenge')).toBe(false);
        });

        test('should request a dependent fork by default', () => {
            const { url } = requestFork({ app: APPS.PROTONPASS });
            expect(new URL(url).searchParams.get('independent')).toEqual('0');
        });

        test('should show the remember me checkbox by default', () => {
            const { url } = requestFork({ app: APPS.PROTONPASS });
            expect(new URL(url).searchParams.has('remember')).toBe(false);
        });

        test('should hide the remember me checkbox when asked', () => {
            const { url } = requestFork({ app: APPS.PROTONPASS, hideRememberMe: true });
            expect(new URL(url).searchParams.get('remember')).toEqual('2');
        });

        test('should request an independent fork when asked', () => {
            const { url } = requestFork({ app: APPS.PROTONPASS, independent: true });
            expect(new URL(url).searchParams.get('independent')).toEqual('1');
        });
    });

    describe('getExtensionForkOptions', () => {
        test('should request an independent extension fork without remember me', () => {
            expect(getExtensionForkOptions({ email: 'user@example.com', safari: false })).toEqual({
                app: APPS.PROTONPASSBROWSEREXTENSION,
                email: 'user@example.com',
                hideRememberMe: true,
                independent: true,
                plan: undefined,
            });
        });

        test('should keep Safari signups on the free plan', () => {
            expect(getExtensionForkOptions({ forkType: ForkType.SIGNUP, safari: true }).plan).toEqual('free');
            expect(getExtensionForkOptions({ forkType: ForkType.SIGNUP, safari: false }).plan).toBeUndefined();
            expect(getExtensionForkOptions({ forkType: ForkType.LOGIN, safari: true }).plan).toBeUndefined();
        });
    });
});
