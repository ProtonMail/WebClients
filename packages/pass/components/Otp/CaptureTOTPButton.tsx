import { type FC, useState } from 'react';
import { useSelector } from 'react-redux';

import { c } from 'ttag';

import { useNotifications } from '@proton/app-context/useNotifications';
import { Button, type ButtonProps } from '@proton/atoms/Button/Button';
import { IcCamera } from '@proton/icons/icons/IcCamera';

import { selectOrgTOTPDisabled } from '../../store/selectors/organization';
import { usePassCore } from '../Core/PassCoreProvider';

/** Whether a 2FA field can be filled from a QR code on the page. Only the
 * extension popup has a page underneath: an expanded popup is a tab of its
 * own, so it would scan Pass itself. Never offered where the organization
 * disallows TOTP, since adding a secret is exactly what it forbids. Callers
 * still decide on the field's own state (empty, plan limit). */
export const useCanCaptureTOTP = (): boolean => {
    const { captureTotpFromPage, popup } = usePassCore();
    const orgTOTPDisabled = useSelector(selectOrgTOTPDisabled);
    return Boolean(captureTotpFromPage) && !popup?.expanded && !orgTOTPDisabled;
};

type Props = Pick<ButtonProps, 'className' | 'size'> & {
    /** Receives the scanned `otpauth://totp` URI. */
    onCapture: (totpUri: string) => unknown;
};

/** Fills a 2FA field from a QR code on the page behind the popup. */
export const CaptureTOTPButton: FC<Props> = ({ className, size = 'medium', onCapture }) => {
    const { captureTotpFromPage } = usePassCore();
    const { createNotification } = useNotifications();
    const [loading, setLoading] = useState(false);

    const onClick = async () => {
        setLoading(true);

        try {
            const result = await captureTotpFromPage!();

            switch (result.type) {
                case 'totp':
                    await onCapture(result.totpUri);
                    /* The field is masked, so a fill alone is just a row of dots. */
                    createNotification({ type: 'success', text: c('Info').t`2FA secret key added.` });
                    break;
                case 'not-totp':
                    createNotification({
                        type: 'warning',
                        text: c('Warning')
                            .t`This QR code is not a 2FA code. Open the page with your 2FA setup QR code and try again.`,
                    });
                    break;
                case 'no-qr':
                    createNotification({
                        type: 'warning',
                        text: c('Warning').t`No QR code found. Make sure it is visible on the page and try again.`,
                    });
                    break;
            }
        } catch {
            createNotification({ type: 'error', text: c('Error').t`Could not scan this page.` });
        } finally {
            setLoading(false);
        }
    };

    return (
        <Button
            icon
            pill
            color="weak"
            shape="solid"
            size={size}
            className={className}
            loading={loading}
            title={c('Action').t`Scan QR code from the current page`}
            onClick={onClick}
        >
            <IcCamera size={size === 'medium' ? 5 : undefined} />
        </Button>
    );
};
