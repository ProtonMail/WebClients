import { useState } from 'react';

import { c } from 'ttag';

import { createAddress } from '@proton/account/addresses/actions';
import type { getSSODomainsSet } from '@proton/account/samlSSO/helper';
import { useNotifications } from '@proton/app-context/useNotifications';
import { Button } from '@proton/atoms/Button/Button';
import Form from '@proton/components/components/form/Form';
import type { ModalProps } from '@proton/components/components/modalTwo/Modal';
import Modal from '@proton/components/components/modalTwo/Modal';
import ModalContent from '@proton/components/components/modalTwo/ModalContent';
import ModalFooter from '@proton/components/components/modalTwo/ModalFooter';
import ModalHeader from '@proton/components/components/modalTwo/ModalHeader';
import { InputField } from '@proton/components/components/v2/field/InputField';
import useFormErrors from '@proton/components/components/v2/useFormErrors';
import useErrorHandler from '@proton/components/hooks/useErrorHandler';
import useLoading from '@proton/hooks/useLoading';
import { useDispatch } from '@proton/redux-shared-store/sharedProvider';
import { getApiError } from '@proton/shared/lib/api/helpers/apiErrorHelper';
import { HTTP_STATUS_CODE } from '@proton/shared/lib/constants';
import { getEmailParts, shouldDisplayEmailNextToName } from '@proton/shared/lib/helpers/email';
import { emailValidator, requiredValidator } from '@proton/shared/lib/helpers/formValidators';
import type { Member, PartialMemberAddress } from '@proton/shared/lib/interfaces/Member';

interface Props extends ModalProps {
    member: Member;
    addresses: PartialMemberAddress[] | undefined;
    ssoDomainsSet: ReturnType<typeof getSSODomainsSet>;
}

// `member.Name` is only the SSO email for users created at their first SSO sign-in, so use the address
const getSSOEmail = (addresses: PartialMemberAddress[] = [], ssoDomainsSet: Set<string>) => {
    const ssoAddress = addresses.find(({ Email }) => ssoDomainsSet.has(getEmailParts(Email)[1].toLowerCase()));
    return (ssoAddress ?? addresses[0])?.Email ?? '';
};

const ChangeSSOEmailModal = ({ member, addresses, ssoDomainsSet, onClose, ...rest }: Props) => {
    const dispatch = useDispatch();
    const handleError = useErrorHandler();
    const { createNotification } = useNotifications();
    const { validator, onFormSubmit } = useFormErrors();
    const [loading, withLoading] = useLoading();
    const [currentEmail] = useState(() => getSSOEmail(addresses, ssoDomainsSet));
    const [email, setEmail] = useState(currentEmail);
    const [apiError, setApiError] = useState('');

    const domainError = (() => {
        const [, domain] = getEmailParts(email.trim());
        if (!ssoDomainsSet.size || ssoDomainsSet.has(domain.toLowerCase())) {
            return '';
        }
        return c('Error').t`Use an email on a domain configured for SSO`;
    })();

    const handleSubmit = async () => {
        if (!onFormSubmit()) {
            return;
        }
        try {
            const [Local, Domain] = getEmailParts(email.trim());
            await dispatch(
                createAddress({
                    member,
                    emailAddressParts: { Local, Domain },
                    setDefault: true,
                    updateSsoLogin: true,
                })
            );
            createNotification({ text: c('Success message').t`SSO email updated` });
            onClose?.();
        } catch (e) {
            const { status, message } = getApiError(e);
            // Invalid, taken or disallowed emails come back as 422 and belong to the field
            if (status === HTTP_STATUS_CODE.UNPROCESSABLE_ENTITY && message) {
                setApiError(message);
                return;
            }
            handleError(e);
        }
    };

    const userName = (
        <b key="user" className="text-break">
            {member.Name || currentEmail}
            {shouldDisplayEmailNextToName(member.Name, currentEmail) && ` (${currentEmail})`}
        </b>
    );

    return (
        <Modal as={Form} onClose={onClose} {...rest} onSubmit={() => withLoading(handleSubmit())}>
            <ModalHeader title={c('Title').t`Change SSO email`} />
            <ModalContent>
                <p className="mt-0 mb-4">
                    {c('Info')
                        .jt`Update the email ${userName} uses to sign in with SSO, for example after it changed in your identity provider. The new email is also added to their addresses.`}
                </p>
                <InputField
                    id="sso-email"
                    label={c('Label').t`Email`}
                    value={email}
                    onValue={(value: string) => {
                        setEmail(value);
                        setApiError('');
                    }}
                    error={validator([requiredValidator(email), emailValidator(email.trim()), domainError, apiError])}
                    disabled={loading}
                    autoFocus
                    data-protonpass-ignore
                />
            </ModalContent>
            <ModalFooter>
                <Button onClick={onClose} disabled={loading}>
                    {c('Action').t`Cancel`}
                </Button>
                <Button loading={loading} type="submit" color="norm">
                    {c('Action').t`Change email`}
                </Button>
            </ModalFooter>
        </Modal>
    );
};

export default ChangeSSOEmailModal;
