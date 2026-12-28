import { c } from 'ttag';

import { useNotifications } from '@proton/app-context/useNotifications';
import type { Input } from '@proton/atoms/Input/Input';
import type { InputFieldProps } from '@proton/atoms/InputField/InputField';
import { InputField } from '@proton/atoms/InputField/InputField';
import Copy from '@proton/components/components/button/Copy';
import clsx from '@proton/utils/clsx';

interface Props extends Omit<InputFieldProps<typeof Input>, 'readonly' | 'unstyled'> {}

const ReadonlyFieldWithCopy = ({ value, inputContainerClassName, ...rest }: Props) => {
    const { createNotification } = useNotifications();

    const onCopy = () => {
        createNotification({ text: c('Info').t`Copied to clipboard` });
    };

    return (
        <InputField
            value={value}
            readOnly
            inputContainerClassName={clsx('w-full', inputContainerClassName)}
            suffix={<Copy size="small" shape="ghost" color="weak" value={`${value}`} onCopy={onCopy} />}
            {...rest}
        />
    );
};

export default ReadonlyFieldWithCopy;
