import type { ReactElement } from 'react';
import { useEffect, useState } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { Input, type InputProps } from '@proton/atoms/Input/Input';
import useToggle from '@proton/hooks/useToggle';
import { IcCheckmark } from '@proton/icons/icons/IcCheckmark';
import { IcCross } from '@proton/icons/icons/IcCross';
import { IcPen } from '@proton/icons/icons/IcPen';
import clsx from '@proton/utils/clsx';
import noop from '@proton/utils/noop';

interface Props extends Omit<InputProps, 'children' | 'onSubmit'> {
    onSubmit: (value: string) => void;
    onCancel?: () => void;
    loading?: boolean;
    initialText?: string | null;
    readOnly?: boolean;
    children?: (props: { submit: (value: string) => void; toggleEditing: () => void }) => React.ReactNode;
    icon?: ReactElement;
    small?: boolean;
    formClassName?: string;
}

const EditableText = ({
    icon = <IcPen />,
    onSubmit,
    onCancel = noop,
    initialText = '',
    children,
    readOnly = false,
    loading,
    disabled,
    formClassName = '',
    ...rest
}: Props) => {
    const [inputValue, setInputValue] = useState(initialText ?? '');
    const { state: editing, toggle: toggleEditing, set: setEditing } = useToggle();

    // Entering or leaving edit mode starts from the stored text, so a draft that was closed instead
    // of confirmed is discarded. Coalescing null keeps the input controlled: an uncontrolled input
    // would keep displaying the discarded draft while submitting the stored value.
    useEffect(() => {
        setInputValue(initialText ?? '');
    }, [editing, initialText]);

    const submit = (value: string) => {
        onSubmit(value);
        setEditing(false);
    };

    const handleFormSubmit = (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        submit(inputValue);
    };

    const handleChangeInputValue = ({ target }: React.ChangeEvent<HTMLInputElement>) => setInputValue(target.value);

    return editing ? (
        <form className={clsx('flex', formClassName)} onSubmit={handleFormSubmit}>
            {children ? (
                children({ submit, toggleEditing })
            ) : (
                <>
                    <div className="flex">
                        <Input
                            autoFocus
                            value={inputValue}
                            onChange={handleChangeInputValue}
                            disabled={loading || disabled}
                            {...rest}
                        />
                    </div>
                    <Button icon type="submit" className="ml-2" title={c('Action').t`Confirm`}>
                        <IcCheckmark alt={c('Action').t`Confirm`} />
                    </Button>
                </>
            )}
            <Button
                icon
                onClick={() => {
                    toggleEditing();
                    onCancel();
                }}
                className="ml-2"
                title={c('Action').t`Close`}
            >
                <IcCross alt={c('Action').t`Close`} />
            </Button>
        </form>
    ) : (
        <>
            {initialText === null ? '--' : initialText}
            {!readOnly && (
                <Button icon onClick={toggleEditing} className="ml-2" title={c('Action').t`Toggle edit`}>
                    {icon}
                </Button>
            )}
        </>
    );
};

export default EditableText;
