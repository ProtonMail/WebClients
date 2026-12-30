import { type FC, useState } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { Form } from '@proton/atoms/Form/Form';
import { InputField } from '@proton/atoms/InputField/InputField';
import { Modal } from '@proton/atoms/Modal/Modal';
import { ModalContent } from '@proton/atoms/Modal/ModalContent';
import { ModalFooter } from '@proton/atoms/Modal/ModalFooter';
import { ModalHeader } from '@proton/atoms/Modal/ModalHeader';
import { PasswordInputTwo } from '@proton/atoms/PasswordInput/PasswordInput';

type Props = {
    onSubmit: (password?: string) => void;
    onClose: () => void;
    title: string;
    unsafeCTA?: string;
};

const isValidPassword = (password: string, confirmation: string): boolean =>
    password.trim().length > 0 && password === confirmation;

export const ExportModal: FC<Props> = ({ onSubmit, onClose, title, unsafeCTA }) => {
    const [password, setPassword] = useState('');
    const [passwordConfirmation, setPasswordConfirmation] = useState('');
    const valid = isValidPassword(password, passwordConfirmation);

    return (
        <Modal
            as={Form}
            onClose={onClose}
            onReset={onClose}
            onSubmit={() => valid && onSubmit(password)}
            open
            size="small"
        >
            <ModalHeader title={title} />
            <ModalContent className="my-2 flex gap-2">
                <InputField
                    as={PasswordInputTwo}
                    autoFocus
                    dense
                    onValue={setPassword}
                    placeholder={c('Placeholder').t`Password`}
                    required
                    value={password}
                />
                <InputField
                    as={PasswordInputTwo}
                    dense
                    onValue={setPasswordConfirmation}
                    placeholder={c('Placeholder').t`Confirm password`}
                    required
                    value={passwordConfirmation}
                />
            </ModalContent>
            <ModalFooter className="flex flex-column items-stretch text-center gap-1">
                <Button className="cta-button" type="submit" color="norm" disabled={!valid}>
                    {c('Action').t`Use this password`}
                </Button>
                {unsafeCTA && (
                    <Button onClick={() => onSubmit()} color="danger" pill>
                        {unsafeCTA}
                    </Button>
                )}
            </ModalFooter>
        </Modal>
    );
};
