import type { ComponentPropsWithoutRef } from 'react';

import { InputFieldContext } from '@proton/atoms/InputField/InputFieldContext';

type FormProps = ComponentPropsWithoutRef<'form'> & { dense?: boolean };

const Form = ({ dense, ...props }: FormProps) => {
    return (
        <InputFieldContext.Provider value={{ dense }}>
            <form
                method="post"
                {...props}
                onSubmit={(event) => {
                    event.preventDefault();
                    props.onSubmit?.(event);
                }}
            />
        </InputFieldContext.Provider>
    );
};

export default Form;
