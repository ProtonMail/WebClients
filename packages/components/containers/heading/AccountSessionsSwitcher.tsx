import type { ReactElement } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { DropdownMenuButton } from '@proton/atoms/Dropdown/DropdownMenuButton';
import { SimpleDropdown } from '@proton/atoms/Dropdown/SimpleDropdown';
import { IcArrowOutFromRectangle } from '@proton/icons/icons/IcArrowOutFromRectangle';
import { IcThreeDotsVertical } from '@proton/icons/icons/IcThreeDotsVertical';

import AccountSessionsList, { type AccountSessionsListProps } from './AccountSessionsList';

interface Props extends AccountSessionsListProps {
    onSignOut: () => void;
    addAccountButton?: ReactElement;
    addAccountButtonDropdown?: ReactElement;
}

const AccountSessionsSwitcher = ({
    sessions,
    onSignOut,
    sessionOptions,
    addAccountButton,
    addAccountButtonDropdown,
}: Props) => {
    return (
        <div className="account-sessions-switcher relative">
            <div className="flex justify-space-between flex-nowrap items-center mx-4 text-sm">
                <span className="text-semibold text-ellipsis">{c('Info').t`Other accounts`}</span>
                <SimpleDropdown
                    as={Button}
                    shape="ghost"
                    size="small"
                    type="button"
                    content={<IcThreeDotsVertical size={4} alt={c('Action').t`More options for accounts`} />}
                    icon
                    data-testid="sessions:other-accounts:more"
                    hasCaret={false}
                >
                    <DropdownMenuButton
                        className="flex flex-nowrap items-center gap-2 text-left"
                        onClick={onSignOut}
                        data-testid="sessions:other-accounts:more:signout-all"
                    >
                        <IcArrowOutFromRectangle className="shrink-0" />
                        {c('Action').t`Sign out of all accounts`}
                    </DropdownMenuButton>
                    {addAccountButtonDropdown}
                </SimpleDropdown>
            </div>
            <AccountSessionsList sessions={sessions} sessionOptions={sessionOptions} />

            {addAccountButton}
        </div>
    );
};

export default AccountSessionsSwitcher;
