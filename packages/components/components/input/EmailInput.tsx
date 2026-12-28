import { useState } from 'react';

import { c } from 'ttag';

import type { InputProps } from '@proton/atoms/Input/Input';
import { InputField } from '@proton/atoms/InputField/InputField';
import { EMAIL_PLACEHOLDER } from '@proton/shared/lib/constants';
import { validateEmailAddress } from '@proton/shared/lib/helpers/email';

interface Props extends InputProps {
    isSubmitted?: boolean;
}

const EmailInput = ({ value = '', isSubmitted, onChange, error, ...rest }: Props) => {
    const [isDirty, setIsDirty] = useState(false);
    const validationError =
        error ?? (value && !validateEmailAddress(String(value)) ? c('Error').t`Invalid email address` : undefined);
    const visibleError = (isDirty || isSubmitted) && validationError;

    return (
        <InputField
            type="email"
            error={visibleError}
            assistContainerClassName={visibleError ? undefined : 'hidden'}
            placeholder={EMAIL_PLACEHOLDER}
            value={value}
            onChange={(event) => {
                setIsDirty(true);
                onChange?.(event);
            }}
            {...rest}
        />
    );
};

export default EmailInput;
