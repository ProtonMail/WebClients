import React, { useState } from 'react';
import type { ChangeEvent } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import Select from '@proton/components/components/select/Select';
import { InputField as InputFieldTwo } from '@proton/components/components/v2/field/InputField';
import { EXPIRATION_OPTIONS } from '@proton/lumo-usage/apiKeysHelpers';
import {
    MAX_API_KEY_NAME_LENGTH,
    getApiKeyNameError,
    useCreatePersonalAccessToken,
} from '@proton/lumo-usage/usePersonalAccessTokens';

export const CreateKeyForm = ({
    onCancel,
    onCreated,
}: {
    onCancel: () => void;
    onCreated: (token: string) => void;
}) => {
    const createToken = useCreatePersonalAccessToken();

    const [name, setName] = useState('');
    const [expirationDays, setExpirationDays] = useState('90');
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [nameError, setNameError] = useState('');

    const handleCreate = async () => {
        if (isSubmitting) {
            return;
        }
        const error = getApiKeyNameError(name);
        if (error) {
            setNameError(error);
            return;
        }

        setIsSubmitting(true);
        setNameError('');
        try {
            const token = await createToken(name, Number(expirationDays));
            if (token) {
                onCreated(token);
            }
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <form
            className="p-5 border radius-12 lumo-bg-control-fill"
            onSubmit={(e) => {
                e.preventDefault();
                void handleCreate();
            }}
        >
            <h4 className="api-keys-form-title m-0 mb-4 lumo-title-medium lumo-color-glyph">{c('collider_2025: Title')
                .t`Create new API key`}</h4>

            <div className="api-keys-form-fields gap-3 items-start">
                <InputFieldTwo
                    id="api-key-name"
                    label={c('Label').t`Key name`}
                    placeholder={c('Placeholder').t`e.g. My automation script`}
                    value={name}
                    onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
                        setName(e.target.value);
                        if (nameError) setNameError('');
                    }}
                    error={nameError}
                    assistContainerClassName={nameError ? undefined : 'hidden'}
                    maxLength={MAX_API_KEY_NAME_LENGTH}
                    autoFocus
                />
                <div className="api-keys-form-expiry">
                    <label
                        className="api-keys-form-expiry-label block m-0 mb-1.5 lumo-label-medium lumo-color-glyph"
                        htmlFor="api-key-expiry"
                    >
                        {c('Label').t`Expires in`}
                    </label>
                    <Select
                        id="api-key-expiry"
                        value={expirationDays}
                        onChange={(e: ChangeEvent<HTMLSelectElement>) => setExpirationDays(e.target.value)}
                        options={EXPIRATION_OPTIONS}
                    />
                </div>
            </div>

            <div className="flex border-top lumo-border items-center justify-end gap-2 mt-4 pt-4 api-keys-form-footer">
                <Button shape="outline" color="weak" onClick={onCancel} disabled={isSubmitting}>
                    {c('Action').t`Cancel`}
                </Button>
                <Button color="norm" type="submit" loading={isSubmitting} disabled={isSubmitting}>
                    {c('Action').t`Create key`}
                </Button>
            </div>
        </form>
    );
};
