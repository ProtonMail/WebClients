import type { ReactNode } from 'react';
import { useState } from 'react';

import { c, msgid } from 'ttag';

import { Avatar } from '@proton/atoms/Avatar/Avatar';
import { Collapsible } from '@proton/atoms/Collapsible/Collapsible';
import { CollapsibleContent } from '@proton/atoms/Collapsible/CollapsibleContent';
import { CollapsibleHeader } from '@proton/atoms/Collapsible/CollapsibleHeader';
import { Href } from '@proton/atoms/Href/Href';
import { Input } from '@proton/atoms/Input/Input';
import Checkbox from '@proton/components/components/input/Checkbox';
import Radio from '@proton/components/components/input/Radio';
import { Tabs } from '@proton/components/components/tabs/Tabs';
import { IcMagnifier } from '@proton/icons/icons/IcMagnifier';
import { IcUser } from '@proton/icons/icons/IcUser';
import { IcUsersFilled } from '@proton/icons/icons/IcUsersFilled';
import { SERVER_FEATURES } from '@proton/shared/lib/constants';
import { getInitials } from '@proton/shared/lib/helpers/string';
import clsx from '@proton/utils/clsx';

import { useEntityTableSearch } from '../../../../../hooks/useEntityTableSearch';
import type { GatewayDto, GatewayGroup, GatewayUser } from '../../../../../types/Gateway';

type PartialGateway = Pick<GatewayDto, 'features' | 'userIds' | 'groupIds'>;

interface Props {
    users: readonly GatewayUser[];
    groups: readonly GatewayGroup[];
    model: PartialGateway;
    changeModel: (model: Partial<PartialGateway>) => void;
}

const LIST_MAX_HEIGHT = { '--max-h-custom': '21.25rem' };
const COUNT_MIN_WIDTH = { '--min-w-custom': '1.25rem' };
type Scope = 'groups' | 'users';

const toggle = (ids: string[], id: string) =>
    ids.includes(id) ? ids.filter((current) => current !== id) : [...ids, id];

const ScopeCard = ({
    id,
    label,
    selected,
    onSelect,
}: {
    id: string;
    label: string;
    selected: boolean;
    onSelect: () => void;
}) => (
    <Radio
        id={id}
        name="gateway-access-scope"
        checked={selected}
        onChange={onSelect}
        className={clsx(
            'flex flex-nowrap items-center flex-1 p-3 rounded-lg border',
            selected ? 'border-primary' : 'border-weak'
        )}
    >
        <span className="text-semibold">{label}</span>
    </Radio>
);

const AccessRow = ({
    id,
    name,
    meta,
    avatar,
    checked,
    onToggle,
}: {
    id: string;
    name: string;
    meta?: string;
    avatar: ReactNode;
    checked: boolean;
    onToggle: () => void;
}) => (
    <li>
        <Checkbox
            id={id}
            checked={checked}
            onChange={onToggle}
            gap="gap-3"
            className="w-full min-w-0 flex flex-nowrap items-center px-1 py-2 rounded interactive-pseudo-inset"
        >
            <Avatar color="weak" className="shrink-0">
                {avatar}
            </Avatar>
            <span className="flex-1 min-w-0 text-ellipsis">{name}</span>
            {meta && <span className="min-w-0 max-w-1/2 text-ellipsis color-weak text-sm">{meta}</span>}
        </Checkbox>
    </li>
);

export const GatewayAccessSelection = ({ users, groups, model, changeModel }: Props) => {
    const specific = (model.features & SERVER_FEATURES.DOUBLE_RESTRICTION) !== 0;
    const selectedGroupIds = model.groupIds ?? [];
    const selectedUserIds = model.userIds ?? [];

    const [chosenScope, setScope] = useState<Scope | undefined>(() =>
        selectedUserIds.length > 0 && selectedGroupIds.length === 0 ? 'users' : undefined
    );
    const scope: Scope = chosenScope ?? (groups.length === 0 ? 'users' : 'groups');
    const [query, setQuery] = useState('');

    const { filteredEntities: shownUsers } = useEntityTableSearch(
        [...users],
        query,
        (user) => `${user.Name ?? ''} ${user.Email}`
    );
    const { filteredEntities: shownGroups } = useEntityTableSearch([...groups], query, (group) => group.Name);

    const everybody = () =>
        changeModel({
            features: model.features & ~SERVER_FEATURES.DOUBLE_RESTRICTION,
        });
    const chosen = () =>
        changeModel({
            features: model.features | SERVER_FEATURES.DOUBLE_RESTRICTION,
        });

    const setGroups = (groupIds: string[]) => changeModel({ groupIds });
    const setUsers = (userIds: string[]) => changeModel({ userIds });

    const onScopeChange = (next: Scope) => {
        setScope(next);
        setQuery('');
    };

    const selectedInScope = scope === 'groups' ? selectedGroupIds : selectedUserIds;
    const shownInScope =
        scope === 'groups' ? shownGroups.map(({ GroupID }) => GroupID) : shownUsers.map(({ ID }) => ID);
    const allChosen = shownInScope.length > 0 && shownInScope.every((id) => selectedInScope.includes(id));

    const toggleAll = () => {
        const next = allChosen
            ? selectedInScope.filter((id) => !shownInScope.includes(id))
            : [...new Set([...selectedInScope, ...shownInScope])];
        return scope === 'groups' ? setGroups(next) : setUsers(next);
    };

    const countOf = (value: number, tab: Scope) => (
        <span
            className={clsx(
                'min-w-custom px-1 rounded-full text-xs text-semibold text-center text-tabular-nums',
                tab === scope ? 'bg-primary' : 'bg-strong color-norm'
            )}
            style={COUNT_MIN_WIDTH}
        >
            {value}
        </span>
    );

    const tabs: { scope: Scope; title: string; titleNode: ReactNode }[] = [
        {
            scope: 'groups',
            title: c('Label').t`Groups`,
            titleNode: (
                <span className="flex flex-nowrap items-center gap-2">
                    <IcUsersFilled className="shrink-0" />
                    {c('Label').t`Groups`}
                    {countOf(selectedGroupIds.length, 'groups')}
                </span>
            ),
        },
        {
            scope: 'users',
            title: c('Label').t`Users`,
            titleNode: (
                <span className="flex flex-nowrap items-center gap-2">
                    <IcUser className="shrink-0" />
                    {c('Label').t`Users`}
                    {countOf(selectedUserIds.length, 'users')}
                </span>
            ),
        },
    ];

    const groupsLink = (
        <Href key="groups-link" href="/user-groups" target="_self">
            {c('Link').t`Groups`}
        </Href>
    );

    return (
        <Collapsible externallyControlled expandByDefault={specific} className="flex flex-column flex-nowrap gap-3">
            <CollapsibleHeader as="div" disableContainerToggle>
                <div className="flex flex-nowrap gap-2">
                    <ScopeCard
                        id="gateway-access-everybody"
                        label={c('Label').t`All users`}
                        selected={!specific}
                        onSelect={everybody}
                    />
                    <ScopeCard
                        id="gateway-access-chosen"
                        label={c('Label').t`Specific users`}
                        selected={specific}
                        onSelect={chosen}
                    />
                </div>
            </CollapsibleHeader>
            <CollapsibleContent animated>
                <div className="flex flex-column flex-nowrap gap-3">
                    <Tabs
                        fullWidth
                        value={tabs.findIndex((tab) => tab.scope === scope)}
                        onChange={(index) => onScopeChange(tabs[index].scope)}
                        tabs={tabs}
                    />

                    {scope === 'groups' && groups.length === 0 ? (
                        <p className="m-0 color-weak text-sm">
                            {
                                // translator: ${groupsLink} is a link labelled "Groups" that opens the Groups page
                                c('Info').jt`To create your first user group, go to ${groupsLink}.`
                            }
                        </p>
                    ) : (
                        <>
                            <div className="flex flex-nowrap items-center gap-3">
                                <Checkbox
                                    id="gateway-access-all"
                                    className="shrink-0"
                                    checked={allChosen}
                                    onChange={toggleAll}
                                    aria-label={
                                        // translator: selects every group or user currently listed in the open tab
                                        c('Action').t`Select all`
                                    }
                                />
                                <Input
                                    className="flex-1"
                                    value={query}
                                    onChange={({ target }) => setQuery(target.value)}
                                    prefix={<IcMagnifier />}
                                    placeholder={
                                        scope === 'groups' ? c('Action').t`Search groups` : c('Action').t`Search users`
                                    }
                                />
                            </div>

                            <ul className="unstyled m-0 max-h-custom overflow-y-auto" style={LIST_MAX_HEIGHT}>
                                {scope === 'groups'
                                    ? shownGroups.map((group) => (
                                          <AccessRow
                                              key={group.GroupID}
                                              id={`gateway-access-group-${group.GroupID}`}
                                              name={group.Name}
                                              meta={c('Label').ngettext(
                                                  msgid`${group.UserCount} user`,
                                                  `${group.UserCount} users`,
                                                  group.UserCount
                                              )}
                                              avatar={<IcUsersFilled />}
                                              checked={selectedGroupIds.includes(group.GroupID)}
                                              onToggle={() => setGroups(toggle(selectedGroupIds, group.GroupID))}
                                          />
                                      ))
                                    : shownUsers.map((user) => (
                                          <AccessRow
                                              key={user.ID}
                                              id={`gateway-access-user-${user.ID}`}
                                              name={user.Name || user.Email}
                                              meta={user.Name ? user.Email : undefined}
                                              avatar={getInitials(user.Name || user.Email)}
                                              checked={selectedUserIds.includes(user.ID)}
                                              onToggle={() => setUsers(toggle(selectedUserIds, user.ID))}
                                          />
                                      ))}
                            </ul>
                        </>
                    )}
                </div>
            </CollapsibleContent>
        </Collapsible>
    );
};
