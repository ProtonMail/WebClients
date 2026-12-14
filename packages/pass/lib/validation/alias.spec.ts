import { validateAliasForm } from './alias';

const validate = (aliasPrefix: string) =>
    validateAliasForm({ aliasPrefix, aliasSuffix: undefined, mailboxes: [{ id: 1, email: 'user@example.com' }] });

describe('`validateAliasForm`', () => {
    test('should map rust prefix errors to their message', async () => {
        expect((await validate('')).aliasPrefix).toBe('Missing alias prefix');
        expect((await validate('a..b')).aliasPrefix).toBe('2 consecutive dots are not allowed');
        expect((await validate('Abc')).aliasPrefix).toBe(
            'Only alphanumeric lowercase characters, dots, hyphens and underscores are allowed'
        );
    });

    test('should accept a valid prefix', async () => {
        expect((await validate('valid.prefix')).aliasPrefix).toBeUndefined();
    });
});
