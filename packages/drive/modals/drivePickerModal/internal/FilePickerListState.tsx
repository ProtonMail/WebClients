import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { CircleLoader } from '@proton/atoms/CircleLoader/CircleLoader';
import clsx from '@proton/utils/clsx';

import type { FilePickerViewProps } from './FilePickerModalView';

/** What the list shows instead of rows: a loader, an error with a retry, or the empty folder. Nothing otherwise. */
export const FilePickerListState = ({
    listing,
    retry,
    emptyLabel,
}: Pick<FilePickerViewProps, 'listing' | 'retry'> & { emptyLabel?: string }) => {
    const className = 'flex flex-column items-center justify-center gap-3 py-12';
    // Once the first items are in, the list shows them and the loader moves to the header and the last row.
    if (listing.status === 'loading' && listing.rows.length === 0) {
        return (
            <output className={className}>
                <CircleLoader size="medium" />
                <span className="sr-only">{c('Info').t`Loading`}</span>
            </output>
        );
    }
    if (listing.status === 'error') {
        return (
            <div className={className} role="alert">
                <span className="color-weak">{c('Error').t`Couldn't load this folder.`}</span>
                <Button shape="outline" size="small" onClick={retry}>
                    {c('Action').t`Try again`}
                </Button>
            </div>
        );
    }
    if (listing.status === 'loaded' && listing.incomplete) {
        return (
            <div className="flex items-center justify-center gap-3 py-4" role="alert">
                <span className="color-weak">{c('Error').t`We were not able to load some items`}</span>
                <Button shape="outline" size="small" onClick={retry}>
                    {c('Action').t`Try again`}
                </Button>
            </div>
        );
    }
    if (listing.status === 'loaded' && listing.rows.length === 0) {
        return <div className={clsx(className, 'color-weak')}>{emptyLabel ?? c('Info').t`This folder is empty`}</div>;
    }
    return null;
};
