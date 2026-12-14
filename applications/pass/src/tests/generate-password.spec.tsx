import { DEFAULT_CLIPBOARD_TTL } from '@proton/pass/lib/clipboard/types';
import {
    copyField,
    fillForm,
    fillGeneratedPassword,
    getGeneratedPassword,
    itemView,
    openNewItemForm,
    openPasswordGenerator,
    passwordGenerator,
    submitForm,
    togglePasswordOption,
} from '@proton/pass/utils/tests/actions';
import { createTestVault } from '@proton/pass/utils/tests/fixtures/shares';

import { renderPrivateApp } from './render';

vi.mock(import('@proton/pass/lib/items/item.requests'), async (importOriginal) => ({
    ...(await importOriginal()),
    ...(await import('@proton/pass/testing/item.requests.mock')),
}));

describe('Generate a password', () => {
    const personal = createTestVault({ name: 'Personal' });

    test('create a login with a memorable password following the generator options', async () => {
        const { writeToClipboard } = renderPrivateApp({ state: { shares: [personal] } });

        await openNewItemForm('Login');
        await openPasswordGenerator();
        expect(await passwordGenerator().findByText('Strong', { ignore: '.sr-only' })).toBeInTheDocument();
        expect(getGeneratedPassword()).toMatch(/[A-Z]/);

        await togglePasswordOption('Capitalize');
        const generated = getGeneratedPassword();
        expect(generated).not.toMatch(/[A-Z]/);
        expect(generated.split('-')).toHaveLength(5);

        await fillGeneratedPassword();
        await fillForm({ Title: 'Bank' });
        await submitForm('Create login');
        await itemView().findByRole('heading', { name: 'Bank' });

        await copyField('Password');
        expect(writeToClipboard).toHaveBeenCalledWith(generated, DEFAULT_CLIPBOARD_TTL, false);
    });
});
