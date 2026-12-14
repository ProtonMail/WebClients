import { type ReactNode, useRef } from 'react';
import type { List } from 'react-virtualized';

import { c } from 'ttag';

import { Collapsible } from '@proton/atoms/Collapsible/Collapsible';
import { CollapsibleContent } from '@proton/atoms/Collapsible/CollapsibleContent';
import { CollapsibleHeader } from '@proton/atoms/Collapsible/CollapsibleHeader';
import { CollapsibleHeaderIconButton } from '@proton/atoms/Collapsible/CollapsibleHeaderIconButton';
import Checkbox from '@proton/components/components/input/Checkbox';
import { IcChevronDown } from '@proton/icons/icons/IcChevronDown';

import { useFeatureFlag } from '../../../hooks/useFeatureFlag';
import type { AccessTarget } from '../../../lib/access/types';
import { getInviteExpiration } from '../../../lib/invites/invite.utils';
import { PassFeature } from '../../../types/api/features';
import { ShareRole } from '../../../types/data/shares';
import type { InviteFormMemberItem, InviteFormStep } from '../../../types/forms/invite';
import { VirtualList } from '../../Layout/List/VirtualList';
import { AccessExpirationSelect } from '../Access/AccessExpirationSelect';
import { AccessRoleToggle } from '../Access/AccessRoleToggle';
import { InviteMember } from './InviteMember';

type Props = {
    heading?: ReactNode;
    members: InviteFormMemberItem[];
    target: AccessTarget;
    showSensitiveContentToggle?: boolean;
    onStep: (step: InviteFormStep) => Promise<void>;
    onUpdate: (members: InviteFormMemberItem[]) => Promise<void>;
};

const ROW_HEIGHT = 64;

export const InviteStepPermissions = ({
    heading,
    members,
    target,
    showSensitiveContentToggle = true,
    onStep,
    onUpdate,
}: Props) => {
    const listRef = useRef<List>(null);
    const hiddenPasswordEnabled = useFeatureFlag(PassFeature.Pass__V1_44__ShareWithHiddenPassword);
    const expirationEnabled = useFeatureFlag(PassFeature.Pass__V1_44__ShareWithExpiration);
    const allowViewersToSeePasswords = members.every(({ value }) => !value.hideSensitiveContent);
    const hasAdminMember = members.some(({ value }) => value.role === ShareRole.MANAGER);
    const expiration = getInviteExpiration(members);
    const showExpiration = expirationEnabled && expiration.applicable;
    const showSensitiveContent = hiddenPasswordEnabled && showSensitiveContentToggle;

    const setHideSensitiveContent = (hideSensitiveContent: boolean) =>
        onUpdate(members.map(({ id, value }) => ({ id, value: { ...value, hideSensitiveContent } })));

    const setExpirationTime = (expirationTime: InviteFormMemberItem['value']['expirationTime']) =>
        onUpdate(members.map(({ id, value }) => ({ id, value: { ...value, expirationTime } })));

    return (
        <div className="anime-fade-in h-full flex flex-column gap-y-3 flex-nowrap *:shrink-0">
            {heading}

            {(showExpiration || showSensitiveContent) && (
                <Collapsible>
                    <CollapsibleHeader className="flex flex-nowrap items-center gap-2 mb-2">
                        <div className="flex flex-nowrap items-center gap-1">
                            <CollapsibleHeaderIconButton className="color-norm shrink-0" pill size="small">
                                <IcChevronDown />
                            </CollapsibleHeaderIconButton>
                            <span className="flex-1 text-ellipsis text-semibold color-norm">
                                {c('Label').t`Access settings`}
                            </span>
                        </div>
                    </CollapsibleHeader>

                    <CollapsibleContent>
                        <div className="border border-weak rounded-lg">
                            {showExpiration && (
                                <div className="p-3">
                                    <AccessExpirationSelect
                                        value={expiration.value}
                                        mixed={expiration.mixed}
                                        onChange={setExpirationTime}
                                    />
                                    {hasAdminMember && (
                                        <span className="block color-weak text-sm mt-2">
                                            {c('Info')
                                                .t`Only applies to non-admin members. Admins keep their access indefinitely.`}
                                        </span>
                                    )}
                                </div>
                            )}

                            {showExpiration && showSensitiveContent && <hr className="m-0 border-weak" />}

                            {showSensitiveContent && (
                                <Checkbox
                                    className="p-3 flex-row-reverse w-full"
                                    checked={allowViewersToSeePasswords}
                                    onChange={(e) => setHideSensitiveContent(!e.target.checked)}
                                >
                                    <div className="flex-1">
                                        <span>{c('Label').t`Allow viewers to see passwords`}</span>
                                        {!allowViewersToSeePasswords && (
                                            <span className="block color-weak text-sm">
                                                <span className="block">
                                                    {c('Info')
                                                        .t`Viewers can still autofill. They can't however see or copy passwords.`}
                                                </span>
                                                <span className="block">
                                                    {c('Info')
                                                        .t`A technical user could still extract them from their device, so change passwords when you remove access.`}
                                                </span>
                                                <span className="block">
                                                    {c('Info')
                                                        .t`This only applies to viewers, editors and admins can always see passwords.`}
                                                </span>
                                            </span>
                                        )}
                                    </div>
                                </Checkbox>
                            )}
                        </div>
                    </CollapsibleContent>
                </Collapsible>
            )}

            <Collapsible expandByDefault className="flex flex-column flex-1">
                <CollapsibleHeader
                    className="flex flex-nowrap justify-space-between items-center gap-2 mb-2"
                    disableContainerToggle
                    suffix={
                        <AccessRoleToggle
                            onRoleChange={(role) =>
                                onUpdate(members.map(({ id, value }) => ({ id, value: { ...value, role } })))
                            }
                        />
                    }
                >
                    <div className="flex flex-nowrap items-center gap-1">
                        <CollapsibleHeaderIconButton className="color-norm shrink-0" pill size="small">
                            <IcChevronDown />
                        </CollapsibleHeaderIconButton>
                        <button
                            className="flex-1 text-left text-ellipsis text-semibold color-norm"
                            onClick={() => onStep('members')}
                        >
                            {c('Title').t`Members`} ({members.length})
                        </button>
                    </div>
                </CollapsibleHeader>

                <CollapsibleContent className="flex-1">
                    <div
                        className="h-full min-h-custom overflow-hidden rounded-lg"
                        style={{ '--min-h-custom': `${ROW_HEIGHT * 2}px` }}
                    >
                        <VirtualList
                            ref={listRef}
                            rowHeight={() => ROW_HEIGHT}
                            rowRenderer={({ style, index, key }) => {
                                const member = members[index];

                                const onRemove = async () => {
                                    const update = members.filter(({ id }) => id !== member.id);
                                    await onUpdate(update);
                                    await onStep(update.length === 0 ? 'members' : 'permissions');
                                };

                                const onRoleChange = (role: ShareRole) =>
                                    onUpdate(
                                        members.map(({ id, value }) => ({
                                            id,
                                            value: { ...value, role: id === member.id ? role : value.role },
                                        }))
                                    );

                                return (
                                    <div style={style} key={key}>
                                        <InviteMember
                                            {...member}
                                            target={target}
                                            key={`member-${member.id}`}
                                            onRemove={onRemove}
                                            onRoleChange={onRoleChange}
                                        />
                                    </div>
                                );
                            }}
                            rowCount={members.length}
                        />
                    </div>
                </CollapsibleContent>
            </Collapsible>
        </div>
    );
};
