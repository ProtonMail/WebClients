import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import type { ModalProps } from '@proton/components/components/modalTwo/Modal';
import Prompt from '@proton/components/components/prompt/Prompt';

/** A change of the checkout that replaces the Bitcoin deposit address, or stops checking it for a payment */
export type BitcoinChange =
    | 'billing-period'
    | 'plan'
    | 'currency'
    | 'billing-address'
    | 'apply-code'
    | 'remove-code'
    | 'payment-method';

const getTexts = (change: BitcoinChange) => {
    switch (change) {
        case 'billing-period':
            return { title: c('Title').t`Change billing period?`, action: c('Action').t`Change billing period` };
        case 'plan':
            return { title: c('Title').t`Change plan?`, action: c('Action').t`Change plan` };
        case 'currency':
            return { title: c('Title').t`Change currency?`, action: c('Action').t`Change currency` };
        case 'billing-address':
            return { title: c('Title').t`Change billing address?`, action: c('Action').t`Change billing address` };
        case 'apply-code':
            return { title: c('Title').t`Apply code?`, action: c('Action').t`Apply code` };
        case 'remove-code':
            return { title: c('Title').t`Remove code?`, action: c('Action').t`Remove code` };
        case 'payment-method':
            return { title: c('Title').t`Change payment method?`, action: c('Action').t`Change payment method` };
    }
};

interface Props extends Omit<ModalProps, 'children' | 'title'> {
    change: BitcoinChange;
    onConfirm: () => void;
}

const BitcoinChangeModal = ({ change, onConfirm, ...rest }: Props) => {
    const { title, action } = getTexts(change);

    return (
        <Prompt
            title={title}
            buttons={[
                <Button color="norm" onClick={onConfirm} data-testid="bitcoin-change-confirm">
                    {action}
                </Button>,
                <Button onClick={rest.onClose} data-testid="bitcoin-change-cancel">
                    {c('Action').t`Cancel`}
                </Button>,
            ]}
            {...rest}
        >
            {change === 'payment-method' ? (
                <p>{c('Info')
                    .t`We only check for your Bitcoin payment while Bitcoin is selected. If you switch back to Bitcoin later, the address stays the same.`}</p>
            ) : (
                <p>{c('Info')
                    .t`This creates a new Bitcoin address and amount. Only send Bitcoin to the new address.`}</p>
            )}
            <p>{c('Info').t`If you've already sent a payment, cancel and wait here until it's confirmed.`}</p>
        </Prompt>
    );
};

export default BitcoinChangeModal;
