import { type FC, useState } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import Checkbox from '@proton/components/components/input/Checkbox';
import { IcUser } from '@proton/icons/icons/IcUser';
import { getItemKey } from '@proton/pass/lib/items/item.utils';
import type { RelatedLoginPreview } from '@proton/pass/types/worker/autosave';
import { updateSet } from '@proton/pass/utils/fp/state';

import { LIST_ITEM_HEIGHT, ListItem, ListItemContent } from '../../../../../../../lib/components/Inline/ListItem';
import { ScrollableItemsList } from '../../../../../../../lib/components/Inline/ScrollableItemsList';

type LoginCheckboxProps = {
    checked: boolean;
    disabled: boolean;
    login: RelatedLoginPreview;
    onChange: (checked: boolean) => void;
};

const LoginCheckbox: FC<LoginCheckboxProps> = ({ checked, disabled, login, onChange }) => (
    <div className="h-custom" style={{ '--h-custom': `${LIST_ITEM_HEIGHT}rem` }}>
        <Checkbox
            className="flex flex-row-reverse flex-nowrap items-center h-full px-4"
            gap="gap-3"
            checked={checked}
            disabled={disabled}
            onChange={({ target }) => onChange(target.checked)}
        >
            <div className="flex flex-nowrap flex-1 items-center gap-3">
                <ListItemContent
                    title={login.name}
                    subTitle={login.userIdentifier}
                    icon={{ type: 'icon', icon: IcUser, url: login.url }}
                />
            </div>
        </Checkbox>
    </div>
);

type Props = {
    busy: boolean;
    candidates: RelatedLoginPreview[];
    onAdd: (logins: RelatedLoginPreview[]) => void;
    onSaveAsNew: () => void;
};

export const AutosaveAddWebsite: FC<Props> = ({ busy, candidates, onAdd, onSaveAsNew }) => {
    const [checkedKeys, setCheckedKeys] = useState(() => new Set(candidates.slice(0, 1).map(getItemKey)));
    const checkedLogins = candidates.filter((login) => checkedKeys.has(getItemKey(login)));

    const toggle = (key: string, checked: boolean) =>
        setCheckedKeys(updateSet((keys) => (checked ? keys.add(key) : keys.delete(key))));

    return (
        <>
            <ScrollableItemsList increaseSurface>
                {candidates.length === 1 ? (
                    <ListItem
                        className="rounded-none"
                        title={candidates[0].name}
                        subTitle={candidates[0].userIdentifier}
                        icon={{ type: 'icon', icon: IcUser, url: candidates[0].url }}
                        fakeButton
                    />
                ) : (
                    candidates.map((login) => {
                        const key = getItemKey(login);

                        return (
                            <LoginCheckbox
                                key={key}
                                login={login}
                                checked={checkedKeys.has(key)}
                                disabled={busy}
                                onChange={(checked) => toggle(key, checked)}
                            />
                        );
                    })
                )}
            </ScrollableItemsList>

            <div className="flex justify-space-between items-center shrink-0 gap-3 mt-1">
                <Button
                    pill
                    color="norm"
                    shape="underline"
                    className="text-no-decoration hover:text-underline p-0 pt-1"
                    onClick={onSaveAsNew}
                >
                    {c('Action').t`Save as new`}
                </Button>
                <Button
                    pill
                    color="norm"
                    loading={busy}
                    disabled={busy || checkedLogins.length === 0}
                    onClick={() => onAdd(checkedLogins)}
                >
                    {c('Action').t`Add`}
                </Button>
            </div>
        </>
    );
};
