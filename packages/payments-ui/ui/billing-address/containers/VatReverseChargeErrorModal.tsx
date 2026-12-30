import type { ElementType } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { ButtonLike } from '@proton/atoms/Button/ButtonLike';
import type { ModalProps } from '@proton/atoms/Modal/Modal';
import { Modal } from '@proton/atoms/Modal/Modal';
import { ModalContent } from '@proton/atoms/Modal/ModalContent';
import { ModalFooter } from '@proton/atoms/Modal/ModalFooter';
import { ModalHeader } from '@proton/atoms/Modal/ModalHeader';
import SettingsLink from '@proton/components/components/link/SettingsLink';
import { getInvoicesPathname } from '@proton/payments-hooks/invoices/helpers';

interface VatReverseChargeErrorModalInputs {
    onCancel?: () => void;
    onEditAddress?: () => void;
    disableSpaNavigation?: boolean;
}

type VatReverseChargeErrorModalProps = ModalProps & VatReverseChargeErrorModalInputs;

export const VatReverseChargeErrorModal = (props: VatReverseChargeErrorModalProps) => {
    const { onCancel, onEditAddress, disableSpaNavigation, ...rest } = props;

    const editBillingAddressActionName = c('Action').t`Edit billing address`;
    const editBillingAddressProps = disableSpaNavigation
        ? // SettingsLink is not fully reliable when redirecting from V2 signup page to account dashboard
          { as: 'a' as ElementType, href: getInvoicesPathname(), children: editBillingAddressActionName }
        : { as: SettingsLink, path: getInvoicesPathname(), children: editBillingAddressActionName };

    return (
        <Modal size="small" disableCloseOnEscape {...rest}>
            <ModalHeader title={c('Title').t`Reverse charge not supported`} hasClose={false} />
            <ModalContent>
                <p>{c('Info')
                    .t`Your account is currently configured to apply the reverse charge scheme. This is not supported for the selected plan. To proceed, either remove the VAT number from the billing address or select a different plan.`}</p>
            </ModalContent>
            <ModalFooter>
                <Button
                    onClick={() => {
                        onCancel?.();
                        rest.onClose?.();
                    }}
                >
                    {c('Action').t`Close`}
                </Button>
                <ButtonLike color="norm" onClick={onEditAddress} {...editBillingAddressProps} />
            </ModalFooter>
        </Modal>
    );
};
