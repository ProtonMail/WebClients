import { fireEvent, waitFor } from '@testing-library/react';
import { Formik } from 'formik';

import { selectOrgTOTPDisabled } from '../../../../store/selectors/organization';
import type { DeobfuscatedItemExtraField } from '../../../../types/data/items';
import type { TestRenderOptions } from '../../../../utils/tests/render';
import { render } from '../../../../utils/tests/render';
import { Field } from '../Field';
import { ExtraFieldComponent } from './ExtraField';
import { createExtraField } from './ExtraField.utils';

vi.mock('webextension-polyfill', () => ({ default: {} }));

vi.mock('../../../../store/selectors/organization', async () => ({
    ...(await vi.importActual('../../../../store/selectors/organization')),
    selectOrgTOTPDisabled: vi.fn(),
}));

const mockSelectOrgTOTPDisabled = vi.mocked(selectOrgTOTPDisabled);

const SECRET = 'otpauth://totp/test?secret=JBSWY3DPEHPK3PXP';
const SCANNED = 'otpauth://totp/scanned?secret=KRSXG5CTMVRXEZLU';
const CAPTURE_LABEL = 'Scan QR code from the current page';

type Values = { extraFields: DeobfuscatedItemExtraField[] };

const totpField = (totpUri: string): DeobfuscatedItemExtraField => ({
    type: 'totp',
    fieldName: 'Backup 2FA',
    data: { totpUri },
});

const renderField = (field: DeobfuscatedItemExtraField, options?: TestRenderOptions) =>
    render(
        <Formik<Values> initialValues={{ extraFields: [field] }} onSubmit={vi.fn()}>
            <Field component={ExtraFieldComponent} name="extraFields[0]" type={field.type} onDelete={vi.fn()} />
        </Formik>,
        options
    );

/** The field name input shares the `name` attribute: the value is the last. */
const getValueInput = (container: HTMLElement) =>
    [...container.querySelectorAll<HTMLInputElement>('input[name="extraFields[0]"]')].pop()!;

describe('ExtraFieldComponent page capture', () => {
    const captureTotpFromPage = vi.fn();

    /** Mirrors the extension popup: the capability is provided and the
     * popup is not expanded into a tab of its own. */
    const popupOptions = (expanded = false): TestRenderOptions => ({
        core: { captureTotpFromPage, popup: { expand: vi.fn(), expanded } },
    });

    beforeEach(() => mockSelectOrgTOTPDisabled.mockReturnValue(false));
    afterEach(() => vi.clearAllMocks());

    test('offers the capture action on an empty 2FA field', () => {
        const { getByTitle } = renderField(totpField(''), popupOptions());
        expect(getByTitle(CAPTURE_LABEL)).toBeTruthy();
    });

    test('offers no capture action on other field types', () => {
        const { queryByTitle } = renderField(createExtraField('text'), popupOptions());
        expect(queryByTitle(CAPTURE_LABEL)).toBeNull();
    });

    test('offers no capture action on clients that cannot see a page', () => {
        const { queryByTitle } = renderField(totpField(''));
        expect(queryByTitle(CAPTURE_LABEL)).toBeNull();
    });

    test('offers no capture action when the popup is expanded into a tab', () => {
        const { queryByTitle } = renderField(totpField(''), popupOptions(true));
        expect(queryByTitle(CAPTURE_LABEL)).toBeNull();
    });

    /** Scanning over a stored secret would replace it with no confirmation,
     * and the masked field would not show that anything changed. */
    test('offers no capture action when the field already holds a secret', () => {
        const { queryByTitle } = renderField(totpField(SECRET), popupOptions());
        expect(queryByTitle(CAPTURE_LABEL)).toBeNull();
    });

    test('offers no capture action when the organization disallows TOTP', () => {
        mockSelectOrgTOTPDisabled.mockReturnValue(true);
        const { queryByTitle } = renderField(totpField(''), popupOptions());
        expect(queryByTitle(CAPTURE_LABEL)).toBeNull();
    });

    test('fills the field with the scanned URI and keeps its name', async () => {
        captureTotpFromPage.mockResolvedValue({ type: 'totp', totpUri: SCANNED });

        const { container, getByTitle, findByText, getByDisplayValue } = renderField(totpField(''), popupOptions());
        fireEvent.click(getByTitle(CAPTURE_LABEL));

        expect(await findByText(/2FA secret key added/)).toBeTruthy();

        const input = getValueInput(container);
        await waitFor(() => {
            fireEvent.focus(input);
            expect(input.value).toBe(SCANNED);
        });
        expect(getByDisplayValue('Backup 2FA')).toBeTruthy();
    });

    test('leaves the field alone when the QR code is not a 2FA code', async () => {
        captureTotpFromPage.mockResolvedValue({ type: 'not-totp' });

        const { container, getByTitle, findByText } = renderField(totpField(''), popupOptions());
        fireEvent.click(getByTitle(CAPTURE_LABEL));

        expect(await findByText(/This QR code is not a 2FA code/)).toBeTruthy();
        const input = getValueInput(container);
        fireEvent.focus(input);
        expect(input.value).toBe('');
    });
});
