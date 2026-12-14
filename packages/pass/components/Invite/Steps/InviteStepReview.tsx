import { type ReactNode, useRef } from 'react';
import type { List } from 'react-virtualized';

import { c } from 'ttag';

import type { AccessTarget } from '../../../lib/access/types';
import { getInviteExpiration } from '../../../lib/invites/invite.utils';
import type { InviteFormMemberItem } from '../../../types/forms/invite';
import { epochToDate } from '../../../utils/time/format';
import { VirtualList } from '../../Layout/List/VirtualList';
import { InviteMember } from './InviteMember';

type Props = {
    heading?: ReactNode;
    members: InviteFormMemberItem[];
    target: AccessTarget;
    title: string;
};

const ROW_HEIGHT = 64;

export const InviteStepReview = ({ heading, members, target, title }: Props) => {
    const listRef = useRef<List>(null);
    const expiration = getInviteExpiration(members);
    const expirationDate = expiration.value ? epochToDate(expiration.value) : undefined;

    return (
        <div className="anime-fade-in h-full flex flex-column gap-y-3 flex-nowrap *:shrink-0">
            <h2 className="text-xl text-bold mt-2">{c('Title').t`Review and share`}</h2>
            <div>
                <div className="color-weak text-semibold">{title}</div>
                {heading}
            </div>

            <div className="color-weak text-semibold"> {c('Label').t`Members`}</div>

            {expirationDate && (
                <div className="color-weak text-sm">{c('Info').t`Members will lose access on ${expirationDate}`}</div>
            )}

            {expiration.mixed && (
                <div className="color-weak text-sm">{c('Info').t`Some members have an access expiration`}</div>
            )}

            <div
                className="flex-1 min-h-custom overflow-hidden rounded-lg"
                style={{ '--min-h-custom': `${ROW_HEIGHT * 2}px` }}
            >
                <VirtualList
                    ref={listRef}
                    rowHeight={() => ROW_HEIGHT}
                    rowRenderer={({ style, index, key }) => {
                        const member = members[index];

                        return (
                            <div style={style} key={key}>
                                <InviteMember {...member} target={target} key={`review-${member.id}`} />
                            </div>
                        );
                    }}
                    rowCount={members.length}
                />
            </div>
        </div>
    );
};
