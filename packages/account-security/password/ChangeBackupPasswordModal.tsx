import { useState } from 'react';

import { c } from 'ttag';

import { usePasswordPolicies } from '@proton/account/passwordPolicies/hooks';
import { AuthDeviceNonExistingError } from '@proton/account/sso/authDevice';
import { changeSSOUserBackupPassword } from '@proton/account/sso/passwordActions';
import { useNotifications } from '@proton/app-context/useNotifications';
import { Button } from '@proton/atoms/Button/Button';
import { Form } from '@proton/atoms/Form/Form';
import { useFormErrors } from '@proton/atoms/Form/useFormErrors';
import type { ModalProps } from '@proton/atoms/Modal/Modal';
import { Modal } from '@proton/atoms/Modal/Modal';
import { ModalContent } from '@proton/atoms/Modal/ModalContent';
import { ModalFooter } from '@proton/atoms/Modal/ModalFooter';
import { ModalHeader } from '@proton/atoms/Modal/ModalHeader';
import PasswordWithPolicyInputs from '@proton/components/components/passwordPolicy/PasswordWithPolicyInputs';
import { usePasswordPolicyValidation } from '@proton/components/components/passwordPolicy/usePasswordPolicyValidation';
import useErrorHandler from '@proton/components/hooks/useErrorHandler';
import useLoading from '@proton/hooks/useLoading';
import { useDispatch } from '@proton/redux-shared-store/sharedProvider';
import { BRAND_NAME } from '@proton/shared/lib/constants';

interface Props extends ModalProps {}

const ChangeBackupPasswordModal = ({ ...rest }: Props) => {
    const dispatch = useDispatch();
    const formErrors = useFormErrors();
    const { onFormSubmit } = formErrors;
    const [loading, withLoading] = useLoading();
    const newBackupPasswordState = useState('');
    const [newBackupPassword] = newBackupPasswordState;
    const confirmPasswordState = useState('');
    const handleError = useErrorHandler();
    const { createNotification } = useNotifications();
    const passwordPolicyValidation = usePasswordPolicyValidation(newBackupPassword, usePasswordPolicies());
    const passwordPolicyError = !passwordPolicyValidation.valid;

    return (
        <Modal
            as={Form}
            onClose={rest.onClose}
            {...rest}
            onSubmit={() => {
                if (!onFormSubmit() || passwordPolicyError) {
                    return;
                }
                withLoading(
                    dispatch(changeSSOUserBackupPassword({ newBackupPassword }))
                        .then(() => {
                            createNotification({ text: c('Success').t`Backup password updated` });
                            rest.onClose?.();
                        })
                        .catch((e) => {
                            if (e instanceof AuthDeviceNonExistingError) {
                                createNotification({
                                    text: c('sso').t`Sign out and in again to change your backup password`,
                                    type: 'error',
                                });
                                return;
                            }
                            handleError(e);
                        })
                );
            }}
        >
            <ModalHeader title={c('sso').t`Change backup password`} />
            <ModalContent>
                <div className="mb-6">
                    {c('Info')
                        .t`${BRAND_NAME}'s encryption technology means that nobody can access your password - not even us.`}
                    <br /> <br />
                    {c('sso')
                        .t`Make sure you save it somewhere safe so that you can get back into your account if you lose access to your Identity Provider credentials.`}
                </div>
                <PasswordWithPolicyInputs
                    passwordState={newBackupPasswordState}
                    confirmPasswordState={confirmPasswordState}
                    passwordPolicyValidation={passwordPolicyValidation}
                    formErrors={formErrors}
                    formLabels={{
                        password: c('sso').t`New backup password`,
                        confirmPassword: c('sso').t`Confirm backup password`,
                    }}
                    loading={loading}
                    isAboveModal={true}
                    autoFocus={true}
                />
            </ModalContent>
            <ModalFooter>
                <Button onClick={rest.onClose}>{c('Action').t`Cancel`}</Button>
                <Button loading={loading} type="submit" color="norm">
                    {c('Action').t`Save`}
                </Button>
            </ModalFooter>
        </Modal>
    );
};

export default ChangeBackupPasswordModal;
