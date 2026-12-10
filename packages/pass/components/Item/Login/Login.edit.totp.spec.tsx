import { fireEvent, waitFor } from '@testing-library/react';
import { Formik } from 'formik';

import { selectTOTPLimits } from '../../../store/selectors/limits';
import { selectOrgTOTPDisabled } from '../../../store/selectors/organization';
import type { LoginItemFormValues } from '../../../types/forms/item';
import type { TestRenderOptions } from '../../../utils/tests/render';
import { render } from '../../../utils/tests/render';
import { LoginEditTOTP } from './Login.edit.totp';

vi.mock('webextension-polyfill', () => ({ default: {} }));

vi.mock('../../../store/selectors/limits', async () => ({
    ...(await vi.importActual('../../../store/selectors/limits')),
    selectTOTPLimits: vi.fn(),
}));

vi.mock('../../../store/selectors/organization', async () => ({
    ...(await vi.importActual('../../../store/selectors/organization')),
    selectOrgTOTPDisabled: vi.fn(),
}));

const mockSelectOrgTOTPDisabled = vi.mocked(selectOrgTOTPDisabled);
const mockSelectTOTPLimits = vi.mocked(selectTOTPLimits);

const SECRET = 'otpauth://totp/test?secret=JBSWY3DPEHPK3PXP';
const SCANNED = 'otpauth://totp/scanned?secret=KRSXG5CTMVRXEZLU';

const CAPTURE_LABEL = 'Scan QR code from the current page';

const renderField = (totpUri: string, options?: TestRenderOptions) =>
    render(
        <Formik<Partial<LoginItemFormValues>> initialValues={{ totpUri }} onSubmit={vi.fn()}>
            {(form) => <LoginEditTOTP form={form as any} />}
        </Formik>,
        options
    );

const getTOTPInput = (container: HTMLElement) => container.querySelector<HTMLInputElement>('input[name="totpUri"]');

describe('LoginEditTOTP', () => {
    const setPolicy = ({ orgTOTPDisabled = false, needsUpgrade = false }) => {
        mockSelectOrgTOTPDisabled.mockReturnValue(orgTOTPDisabled);
        mockSelectTOTPLimits.mockReturnValue({ needsUpgrade } as ReturnType<typeof selectTOTPLimits>);
    };

    afterEach(() => vi.clearAllMocks());

    test('renders the secret field when nothing restricts TOTP', () => {
        setPolicy({});
        const { container, queryByText } = renderField('');
        expect(getTOTPInput(container)).not.toBeNull();
        expect(queryByText('Upgrade')).toBeNull();
    });

    test('renders nothing when the organization disallows TOTP and the item has no secret', () => {
        setPolicy({ orgTOTPDisabled: true });
        const { container, queryByText } = renderField('');
        expect(getTOTPInput(container)).toBeNull();
        expect(queryByText('2FA secret key (TOTP)')).toBeNull();
    });

    test('keeps an existing secret editable when the organization disallows TOTP', () => {
        setPolicy({ orgTOTPDisabled: true });
        const { container } = renderField(SECRET);
        const input = getTOTPInput(container)!;
        fireEvent.focus(input);
        expect(input.value).toBe(SECRET);
    });

    test('shows the upsell instead of the field when the plan limit is reached', () => {
        setPolicy({ needsUpgrade: true });
        const { container, getByText } = renderField('');
        expect(getTOTPInput(container)).toBeNull();
        expect(getByText('Upgrade')).toBeTruthy();
    });

    describe('page capture', () => {
        const captureTotpFromPage = vi.fn();

        /** Mirrors the extension popup: the capability is provided and the
         * popup is not expanded into a tab of its own. */
        const popupOptions = (expanded = false): TestRenderOptions => ({
            core: { captureTotpFromPage, popup: { expand: vi.fn(), expanded } },
        });

        test('offers no capture action on clients that cannot see a page', () => {
            setPolicy({});
            const { queryByTitle } = renderField('');
            expect(queryByTitle(CAPTURE_LABEL)).toBeNull();
        });

        test('offers no capture action when the popup is expanded into a tab', () => {
            setPolicy({});
            const { queryByTitle } = renderField('', popupOptions(true));
            expect(queryByTitle(CAPTURE_LABEL)).toBeNull();
        });

        /** Scanning over a stored secret would replace it with no confirmation,
         * and the masked field would not show that anything changed. */
        test('offers no capture action when a secret is already set', () => {
            setPolicy({});
            const { queryByTitle } = renderField(SECRET, popupOptions());
            expect(queryByTitle(CAPTURE_LABEL)).toBeNull();
        });

        /** The field is rendered here only to read or remove the existing
         * secret, so it must not offer a way to add one. */
        test('offers no capture action when the organization disallows TOTP', () => {
            setPolicy({ orgTOTPDisabled: true });
            const { container, queryByTitle } = renderField(SECRET, popupOptions());
            expect(getTOTPInput(container)).not.toBeNull();
            expect(queryByTitle(CAPTURE_LABEL)).toBeNull();
        });

        test('fills the field with the scanned URI', async () => {
            setPolicy({});
            captureTotpFromPage.mockResolvedValue({ type: 'totp', totpUri: SCANNED });

            const { container, getByTitle, findByText } = renderField('', popupOptions());
            fireEvent.click(getByTitle(CAPTURE_LABEL));

            const input = getTOTPInput(container)!;
            await waitFor(() => {
                fireEvent.focus(input);
                expect(input.value).toBe(SCANNED);
            });

            /** The field masks the value, so the confirmation is the only
             * visible sign the scan found something. */
            expect(await findByText(/2FA secret key added/)).toBeTruthy();
        });

        test('warns and leaves the field alone when the page holds no QR code', async () => {
            setPolicy({});
            captureTotpFromPage.mockResolvedValue({ type: 'no-qr' });

            const { container, getByTitle, findByText } = renderField('', popupOptions());
            fireEvent.click(getByTitle(CAPTURE_LABEL));

            expect(await findByText(/No QR code found/)).toBeTruthy();
            fireEvent.focus(getTOTPInput(container)!);
            expect(getTOTPInput(container)!.value).toBe('');
        });

        /** "No QR code found" would be wrong here: the user can see one on
         * the page, it just is not a 2FA setup code. */
        test('says the QR code is not a 2FA code when it found an unusable one', async () => {
            setPolicy({});
            captureTotpFromPage.mockResolvedValue({ type: 'not-totp' });

            const { container, getByTitle, findByText, queryByText } = renderField('', popupOptions());
            fireEvent.click(getByTitle(CAPTURE_LABEL));

            expect(await findByText(/This QR code is not a 2FA code/)).toBeTruthy();
            expect(queryByText(/No QR code found/)).toBeNull();
            fireEvent.focus(getTOTPInput(container)!);
            expect(getTOTPInput(container)!.value).toBe('');
        });

        test('surfaces an error when the capture itself fails', async () => {
            setPolicy({});
            captureTotpFromPage.mockRejectedValue(new Error('denied'));

            const { container, getByTitle, findByText } = renderField('', popupOptions());
            fireEvent.click(getByTitle(CAPTURE_LABEL));

            expect(await findByText(/Could not scan this page/)).toBeTruthy();
            fireEvent.focus(getTOTPInput(container)!);
            expect(getTOTPInput(container)!.value).toBe('');
        });
    });
});
