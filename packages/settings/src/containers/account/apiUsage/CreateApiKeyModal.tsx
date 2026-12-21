import { useState } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import Copy from '@proton/components/components/button/Copy';
import ModalTwo from '@proton/components/components/modalTwo/Modal';
import ModalTwoContent from '@proton/components/components/modalTwo/ModalContent';
import ModalTwoFooter from '@proton/components/components/modalTwo/ModalFooter';
import ModalTwoHeader from '@proton/components/components/modalTwo/ModalHeader';
import type { ModalStateProps } from '@proton/components/components/modalTwo/useModalState';
import Option from '@proton/components/components/option/Option';
import SelectTwo from '@proton/components/components/selectTwo/SelectTwo';
import { InputField as InputFieldTwo } from '@proton/components/components/v2/field/InputField';
import { EXPIRATION_OPTIONS } from '@proton/lumo-usage/apiKeysHelpers';
import {
    MAX_API_KEY_NAME_LENGTH,
    getApiKeyNameError,
    useCreatePersonalAccessToken,
} from '@proton/lumo-usage/usePersonalAccessTokens';

interface Props extends ModalStateProps {
    /** Called once the key exists, whether or not its secret was copied */
    onCreated: () => void;
}

/** Names a new API key and how long it lasts, then shows its secret, which can't be seen again */
const CreateApiKeyModal = ({ onCreated, ...modalProps }: Props) => {
    const createToken = useCreatePersonalAccessToken();
    const [name, setName] = useState('');
    const [expirationDays, setExpirationDays] = useState('90');
    const [nameError, setNameError] = useState<string>();
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [secret, setSecret] = useState<string>();

    const handleCreate = async () => {
        if (isSubmitting) {
            return;
        }
        const error = getApiKeyNameError(name);
        setNameError(error);
        if (error) {
            return;
        }
        setIsSubmitting(true);
        try {
            const token = await createToken(name, Number(expirationDays));
            if (token) {
                setSecret(token);
                onCreated();
            }
        } finally {
            setIsSubmitting(false);
        }
    };

    if (secret) {
        return (
            <ModalTwo {...modalProps} size="medium">
                <ModalTwoHeader title={c('collider_2025: Title').t`Your new API key`} />
                <ModalTwoContent>
                    <p className="mt-0 mb-4 color-warning">
                        {c('collider_2025: Warning').t`This is the only time you'll see this key. Copy it now.`}
                    </p>
                    <div className="flex flex-nowrap items-center gap-2">
                        <InputFieldTwo
                            id="api-key-secret"
                            label={c('Label').t`API key`}
                            value={secret}
                            readOnly
                            className="text-monospace"
                            dense
                        />
                        <Copy value={secret} shape="outline" className="shrink-0" />
                    </div>
                </ModalTwoContent>
                <ModalTwoFooter>
                    <span />
                    <Button color="norm" onClick={modalProps.onClose}>{c('Action').t`Done`}</Button>
                </ModalTwoFooter>
            </ModalTwo>
        );
    }

    return (
        <ModalTwo
            {...modalProps}
            as="form"
            size="medium"
            onSubmit={(event: React.FormEvent) => {
                event.preventDefault();
                void handleCreate();
            }}
        >
            <ModalTwoHeader title={c('collider_2025: Title').t`Create new API key`} />
            <ModalTwoContent>
                <InputFieldTwo
                    id="api-key-name"
                    label={c('Label').t`Key name`}
                    placeholder={c('Placeholder').t`e.g. My automation script`}
                    value={name}
                    onValue={(value: string) => {
                        setName(value);
                        setNameError(undefined);
                    }}
                    error={nameError}
                    maxLength={MAX_API_KEY_NAME_LENGTH}
                    autoFocus
                />
                <InputFieldTwo
                    as={SelectTwo<string>}
                    id="api-key-expiry"
                    label={c('Label').t`Expires in`}
                    value={expirationDays}
                    onValue={(value: string) => setExpirationDays(value)}
                >
                    {EXPIRATION_OPTIONS.map(({ value, text }) => (
                        <Option key={value} value={value} title={text} />
                    ))}
                </InputFieldTwo>
            </ModalTwoContent>
            <ModalTwoFooter>
                <Button onClick={modalProps.onClose} disabled={isSubmitting}>
                    {c('Action').t`Cancel`}
                </Button>
                <Button color="norm" type="submit" loading={isSubmitting}>
                    {c('Action').t`Create key`}
                </Button>
            </ModalTwoFooter>
        </ModalTwo>
    );
};

export default CreateApiKeyModal;
