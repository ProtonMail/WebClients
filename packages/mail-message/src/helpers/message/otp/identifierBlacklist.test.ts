import { identifierBlacklist } from './identifierBlacklist';

describe('identifierBlacklist', () => {
    it.each([
        ['Company no.: 30276582', '30276582'],
        ['VAT number GB123456789', 'GB123456789'],
        ['N° SIRET : 73282932000074', '73282932000074'],
        ['TVA intracommunautaire FR40303265045', 'FR40303265045'],
        ['Kundennummer: 4711081', '4711081'],
        ['USt-IdNr.: DE123456789', 'DE123456789'],
        ['Nº de pedido: 90812345', '90812345'],
        ['CIF: B12345678', 'B12345678'],
        ['Partita IVA 01234567890', '01234567890'],
        ['KvK-nummer: 12345678', '12345678'],
        ['Company no.:\n30276582', '30276582'],
    ])('blacklists the value after "%s"', (text, value) => {
        expect(identifierBlacklist(text).has(value)).toBe(true);
    });

    it.each([
        'Your verification code: 845213',
        'Code to sign in to your account: 845213',
        'Votre code de vérification : 845213',
        'Ihr Bestätigungscode lautet 845213',
        'Enter this code to verify your phone number: 845213',
        'Please confirm your order number.\n845213',
    ])('keeps a code introduced by "%s"', (text) => {
        expect(identifierBlacklist(text).has('845213')).toBe(false);
    });
});
