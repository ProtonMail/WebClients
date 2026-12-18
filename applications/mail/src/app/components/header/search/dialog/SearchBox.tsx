import type { Ref } from 'react';
import { forwardRef } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { IcMagnifier } from '@proton/icons/icons/IcMagnifier';
import clsx from '@proton/utils/clsx';

import type { PublicOf } from '../../../../viewModel/PublicOf';
import { useViewModel } from '../../../../viewModel/useViewModel';
import { FolderPill } from './FolderPill';
import { SearchPill } from './SearchPill';
import type { SearchViewModel } from './viewModels/SearchViewModel';

import './SearchDialog.scss';
import './SearchBox.scss';

interface Props {
    viewModel: PublicOf<SearchViewModel>;
    adaptWidth: boolean;
}

/**
 * The header search box while search is closed. It shows the current search the way the search dialog does, and
 * opens it: clicking a pill or its × opens search first, then does what it does there. The ref is the row of pills,
 * which the dialog opens right over.
 */
const SearchBoxBase = ({ viewModel, adaptWidth }: Props, ref: Ref<HTMLSpanElement>) => {
    const { isOpen, showsSearch, folderPill, filterPills, keyword, label, loading } = useViewModel(viewModel);

    return (
        // eslint-disable-next-line jsx-a11y/prefer-tag-over-role -- the header search box stays the div it was
        <div className={clsx('searchbox flex pl-3 ml-0.5', adaptWidth && 'searchbox--adaptWidth')} role="search">
            <div className="search-box w-full m-auto">
                <div className="search-box-field">
                    {/* Behind the pills: a click anywhere but on a pill opens search */}
                    <button
                        type="button"
                        className="search-box-open"
                        disabled={loading}
                        aria-label={label}
                        onClick={() => {
                            viewModel.open();
                        }}
                        data-shorcut-target="searchbox-button"
                        data-testid="search-box"
                    />
                    <span ref={ref} className="search-box-content">
                        <IcMagnifier size={4} className="shrink-0 color-weak" />
                        {/* The dialog shows the search while open, right over the box */}
                        {isOpen ? null : showsSearch ? (
                            <span className="search-box-pills">
                                <FolderPill viewModel={folderPill} />
                                {filterPills.map((pill) => {
                                    return <SearchPill key={pill.id} viewModel={pill} />;
                                })}
                                {keyword && <span className="search-box-keyword text-ellipsis">{keyword}</span>}
                            </span>
                        ) : (
                            <span className="search-box-placeholder text-ellipsis">
                                {c('Placeholder').t`Search messages`}
                            </span>
                        )}
                    </span>
                </div>
                {showsSearch && (
                    <Button
                        type="button"
                        shape="ghost"
                        color="weak"
                        size="small"
                        className="rounded-sm shrink-0"
                        title={c('Action').t`Clear search`}
                        onClick={() => {
                            viewModel.clear();
                        }}
                        data-testid="clear-button"
                    >
                        {c('Action').t`Clear`}
                    </Button>
                )}
            </div>
        </div>
    );
};

export const SearchBox = forwardRef(SearchBoxBase);
