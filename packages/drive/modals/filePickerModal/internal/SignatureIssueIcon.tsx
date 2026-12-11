import { c } from 'ttag';

import { Tooltip } from '@proton/atoms/Tooltip/Tooltip';
import { IcLockExclamationFilled } from '@proton/icons/icons/IcLockExclamationFilled';

import { NodeType } from '../../../sdk';

/**
 * The Drive explorer's lock icon (`components/SignatureIcon`) for a row whose signature didn't verify. Its own
 * tooltip: the explorer's points to Menu → Details, which the picker doesn't have.
 */
export const SignatureIssueIcon = ({ type, className }: { type: NodeType; className?: string }) => {
    const title =
        type === NodeType.Folder
            ? c('Title').t`This folder has a missing or invalid signature`
            : c('Title').t`This file has a missing or invalid signature`;
    return (
        <Tooltip title={title}>
            <IcLockExclamationFilled className={className} alt={title} data-testid="file-picker-signature-issue" />
        </Tooltip>
    );
};
