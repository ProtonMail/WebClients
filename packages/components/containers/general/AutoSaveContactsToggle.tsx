import type { ChangeEvent } from 'react';

import { Toggle } from '@proton/atoms/Toggle/Toggle';
import { useUpdateMailSetting } from '@proton/mail/hooks/useUpdateMailSetting';

interface Props {
    autoSaveContacts: boolean;
    id?: string;
    className?: string;
}

const AutoSaveContactsToggle = ({ autoSaveContacts, id, className }: Props) => {
    const { update, isLoading } = useUpdateMailSetting();

    const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
        update('AutoSaveContacts', +event.target.checked);
    };

    return (
        <Toggle
            id={id}
            className={className}
            loading={isLoading('AutoSaveContacts')}
            checked={autoSaveContacts}
            onChange={(event) => handleChange(event)}
        />
    );
};

export default AutoSaveContactsToggle;
