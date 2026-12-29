import type { ChangeEvent } from 'react';
import { useState } from 'react';

import { c } from 'ttag';

import type { InputProps } from '@proton/atoms/Input/Input';
import { InputField } from '@proton/atoms/InputField/InputField';
import { getAllFieldLabels } from '@proton/shared/lib/helpers/contacts';
import { validateEmailAddress } from '@proton/shared/lib/helpers/email';
import type { VCardProperty } from '@proton/shared/lib/interfaces/contacts/VCard';

interface Props extends Omit<InputProps, 'value' | 'onChange'> {
    vCardProperty: VCardProperty<string>;
    onChange: (vCardProperty: VCardProperty) => void;
}

const ContactFieldEmail = ({ vCardProperty, onChange, error, ...rest }: Props) => {
    const [isDirty, setIsDirty] = useState(false);
    const label = getAllFieldLabels().email;
    const value = vCardProperty.value ?? '';
    const validationError =
        error ?? (value && !validateEmailAddress(value) ? c('Error').t`Invalid email address` : undefined);
    const visibleError = isDirty && validationError;

    const handleChange = ({ target }: ChangeEvent<HTMLInputElement>) => {
        setIsDirty(true);
        const newValue = target.value;
        onChange({ ...vCardProperty, value: newValue });
    };

    return (
        <InputField
            type="email"
            value={value}
            error={visibleError}
            assistContainerClassName={visibleError ? undefined : 'hidden'}
            placeholder={label}
            onChange={handleChange}
            data-testid={label}
            {...rest}
        />
    );
};

export default ContactFieldEmail;
