import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { Tooltip } from '@proton/atoms/Tooltip/Tooltip';
import useLoading from '@proton/hooks/useLoading';
import { IcTrash } from '@proton/icons/icons/IcTrash';

import type { Session } from './interface';

interface Props {
    session: Session;
    onRevoke?: () => Promise<void>;
    currentUID: string;
}

/** A trash icon button revoking one session. None for the current session, which has its badge instead */
const SessionAction = ({ session, onRevoke, currentUID }: Props) => {
    const [loading, withLoading] = useLoading();

    if (currentUID === session.UID || !onRevoke) {
        return null;
    }

    const appName = session.LocalizedClientName;
    // translator: label of the button revoking one session in the list, e.g. "Revoke session of Proton Mail for Android"
    const label = c('Action for user session').t`Revoke session of ${appName}`;
    return (
        <Tooltip title={c('Action for user session').t`Revoke`}>
            <Button icon shape="ghost" loading={loading} onClick={() => withLoading(onRevoke())}>
                <IcTrash alt={label} />
            </Button>
        </Tooltip>
    );
};

export default SessionAction;
