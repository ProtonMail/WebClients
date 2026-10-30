import type { FC } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { ButtonLike } from '@proton/atoms/Button/ButtonLike';
import { IcUser } from '@proton/icons/icons/IcUser';
import { getItemKey } from '@proton/pass/lib/items/item.utils';
import type { LoginItemPreview } from '@proton/pass/types/worker/data';

import { ListItem } from '../../../../../../../lib/components/Inline/ListItem';
import { ScrollableItemsList } from '../../../../../../../lib/components/Inline/ScrollableItemsList';

type Props = {
    busy: boolean;
    candidates: LoginItemPreview[];
    onAddWebsite: (candidate: LoginItemPreview) => void;
    onCreateNew: () => void;
};

export const AutosaveAddWebsite: FC<Props> = ({ busy, candidates, onAddWebsite, onCreateNew }) => (
    <>
        <ScrollableItemsList increaseSurface>
            {candidates.map((candidate) => (
                <ListItem
                    key={getItemKey(candidate)}
                    className="rounded-none"
                    title={candidate.name}
                    subTitle={candidate.userIdentifier}
                    onClick={() => onAddWebsite(candidate)}
                    disabled={busy}
                    icon={{ type: 'icon', icon: IcUser, url: candidate.url }}
                    action={
                        <ButtonLike as="div" pill color="norm" loading={busy} disabled={busy} className="flex-auto">{c(
                            'Action'
                        ).t`Add website`}</ButtonLike>
                    }
                />
            ))}
        </ScrollableItemsList>

        <div className="flex shrink-0 mt-1">
            <Button
                pill
                color="norm"
                shape="underline"
                className="text-no-decoration hover:text-underline p-0 pt-1"
                onClick={onCreateNew}
            >
                {c('Action').t`Create new login`}
            </Button>
        </div>
    </>
);
