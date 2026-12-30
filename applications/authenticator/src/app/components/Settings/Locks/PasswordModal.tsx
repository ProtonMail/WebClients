import { type FC, type ReactNode, useState } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { Form } from '@proton/atoms/Form/Form';
import { InputField } from '@proton/atoms/InputField/InputField';
import { Modal } from '@proton/atoms/Modal/Modal';
import { ModalContent } from '@proton/atoms/Modal/ModalContent';
import { ModalFooter } from '@proton/atoms/Modal/ModalFooter';
import { ModalHeader } from '@proton/atoms/Modal/ModalHeader';
import { PasswordInputTwo } from '@proton/atoms/PasswordInput/PasswordInput';
import type { AsyncModalState } from '@proton/pass/hooks/useAsyncModalHandles';

export type PasswordModalState = {
    label?: string;
    message?: ReactNode;
    placeholder?: string;
    submitLabel?: string;
    title: string;
};

type Props = Partial<AsyncModalState<{}>> &
    PasswordModalState & {
        onClose: () => void;
        onSubmit: (password: string) => void;
    };

export const PasswordModal: FC<Props> = ({
    title,
    label,
    loading,
    onClose,
    onSubmit,
    placeholder,
    submitLabel,
    open,
    message,
}) => {
    const [password, setPassword] = useState<string>('');

    return (
        <Modal
            as={Form}
            onClose={onClose}
            onReset={onClose}
            onSubmit={() => onSubmit?.(password)}
            open={open}
            size="small"
        >
            <ModalHeader title={title} />
            <ModalContent className="mb-6">
                <div className="mb-4">{message}</div>
                <InputField
                    as={PasswordInputTwo}
                    autoFocus
                    dense
                    disabled={loading}
                    label={label}
                    onValue={setPassword}
                    placeholder={placeholder ?? c('Placeholder').t`Password`}
                    required
                    value={password}
                />
            </ModalContent>
            <ModalFooter>
                <Button pill shape="outline" onClick={onClose} disabled={loading}>
                    {c('Action').t`Cancel`}
                </Button>
                <Button className="cta-button" type="submit" color="norm" loading={loading} disabled={loading}>
                    {submitLabel ?? c('Action').t`Confirm`}
                </Button>
            </ModalFooter>
        </Modal>
    );
};
