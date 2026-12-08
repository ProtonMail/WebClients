import { APPS } from '@proton/shared/lib/constants';

import { getMailBugCategoryValues, getMailOptions } from './bugCategories';

describe('getMailBugCategoryValues', () => {
    it('returns the untranslated option values, dropping the group headings', () => {
        const groupHeadings = getMailOptions({ isAuthenticatorAvailable: true })
            .filter((option) => option.type === 'label')
            .map(({ value }) => value);

        const values = getMailBugCategoryValues();

        expect(values).toContain('Mail problem');
        expect(values).toEqual(expect.not.arrayContaining(groupHeadings));
    });

    it('includes the flag-gated Authenticator category the form itself may hide', () => {
        const withFlagOff = getMailOptions({ isAuthenticatorAvailable: false }).map(({ value }) => value);

        expect(withFlagOff).not.toContain('Authenticator problem');
        expect(getMailBugCategoryValues()).toContain('Authenticator problem');
    });

    it('leaves out the Console category, which only the admin Console offers', () => {
        expect(getMailBugCategoryValues()).not.toContain('Admin Console problem');
    });
});

describe('getMailOptions', () => {
    it('offers the Console category, defaulting to it, only in the admin Console', () => {
        const findConsoleOption = (isConsole: boolean) =>
            getMailOptions({ isAuthenticatorAvailable: true, isConsole }).find(
                (option) => option.type === 'option' && option.value === 'Admin Console problem'
            );

        expect(findConsoleOption(true)).toMatchObject({ app: APPS.PROTONCONSOLE });
        expect(findConsoleOption(false)).toBeUndefined();
    });
});
