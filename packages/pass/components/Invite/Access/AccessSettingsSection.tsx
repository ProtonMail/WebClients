import type { FC } from 'react';

import { c } from 'ttag';

import { useFeatureFlag } from '../../../hooks/useFeatureFlag';
import { useActionRequest } from '../../../hooks/useRequest';
import type { AccessDTO } from '../../../lib/access/types';
import { shareBulkEditExpirationIntent } from '../../../store/actions/creators/access';
import { PassFeature } from '../../../types/api/features';
import type { ShareMember } from '../../../types/data/invites';
import { ShareRole } from '../../../types/data/shares';
import type { MaybeNull } from '../../../types/utils';
import { AccessExpirationSelect } from './AccessExpirationSelect';

type Props = AccessDTO & { canManage: boolean; members: ShareMember[] };

export const AccessSettingsSection: FC<Props> = ({ shareId, itemId, target, canManage, members }) => {
    const expirationEnabled = useFeatureFlag(PassFeature.Pass__V1_44__ShareWithExpiration);
    const bulkEditExpiration = useActionRequest(shareBulkEditExpirationIntent);

    const eligible = members.filter(({ owner, shareRoleId }) => !owner && shareRoleId !== ShareRole.MANAGER);
    const hasAdminMember = members.some(({ shareRoleId }) => shareRoleId === ShareRole.MANAGER);

    if (!canManage || !expirationEnabled || eligible.length === 0) return null;

    const expireTimes = new Set(eligible.map(({ expireTime }) => expireTime ?? null));
    const mixed = expireTimes.size > 1;
    const value = mixed ? null : [...expireTimes][0];

    const onChange = (expireTime: MaybeNull<number>) =>
        bulkEditExpiration.dispatch({ shareId, itemId, target, expireTime });

    return (
        <div className="flex flex-column gap-y-2">
            <div className="color-weak text-sm">{c('Label').t`Access settings`}</div>
            <div className="border border-weak rounded-lg p-3">
                <AccessExpirationSelect
                    value={value}
                    mixed={mixed}
                    onChange={onChange}
                    disabled={bulkEditExpiration.loading}
                />
                {hasAdminMember && (
                    <span className="block color-weak text-sm mt-2">
                        {c('Info').t`Only applies to non-admin members. Admins keep their access indefinitely.`}
                    </span>
                )}
            </div>
        </div>
    );
};
