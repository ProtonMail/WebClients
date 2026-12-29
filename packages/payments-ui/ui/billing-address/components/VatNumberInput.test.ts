import { getVatIdBackendError } from './VatNumberInput';

describe('getVatIdBackendError', () => {
    const invalidAbn = { VatId: 'invalid', VatIdReason: 'GST_NOT_REGISTERED' } as const;

    it('explains confirmed missing GST registration', () => {
        expect(getVatIdBackendError(invalidAbn, 'AU', 'AU51824753556')).toBe(
            'This ABN is not registered for GST. Leave this field empty to continue.'
        );
    });

    it('hides the previous rejection when the ABN is cleared', () => {
        expect(getVatIdBackendError(invalidAbn, 'AU', '')).toBe('');
    });

    it.each([undefined, 'UNKNOWN'])('uses a generic error for reason %s', (VatIdReason) => {
        expect(getVatIdBackendError({ VatId: 'invalid', VatIdReason }, 'AU', 'AU123')).toBe('This field is invalid');
    });

    it('ignores GST registration for other countries', () => {
        expect(getVatIdBackendError(invalidAbn, 'DE', 'DE123')).toBe('This field is invalid');
    });

    it('preserves required errors for an empty field', () => {
        expect(getVatIdBackendError({ ...invalidAbn, VatId: 'missing' }, 'AU', '')).toBe('This field is required');
    });

    it('shows no error for valid or absent results', () => {
        expect(getVatIdBackendError({ ...invalidAbn, VatId: 'ok' }, 'AU', 'AU123')).toBe('');
        expect(getVatIdBackendError(undefined, 'AU', '')).toBe('');
    });
});
