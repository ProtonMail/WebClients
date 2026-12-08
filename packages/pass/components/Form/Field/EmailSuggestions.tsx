import type { FC } from 'react';

import { c } from 'ttag';

import Dropdown from '@proton/components/components/dropdown/Dropdown';
import { DropdownSizeUnit } from '@proton/components/components/dropdown/utils';
import clsx from '@proton/utils/clsx';

import type { EmailSuggestions } from '../../../hooks/useEmailSuggestions';

import './EmailSuggestions.scss';

type Props = { suggestions: EmailSuggestions };

/** Listbox part of the email combobox. Keyboard handling lives on the input
 * itself (see `useEmailSuggestions`), so focus never leaves the field. */
export const EmailSuggestionsDropdown: FC<Props> = ({ suggestions }) => {
    const { activeIndex, anchorRef, highlight, isOpen, listboxId, select, close } = suggestions;

    return (
        <Dropdown
            anchorRef={anchorRef}
            autoClose={false}
            disableDefaultArrowNavigation
            disableFocusTrap
            isOpen={isOpen}
            offset={4}
            onClose={close}
            originalPlacement="bottom-start"
            size={{ width: DropdownSizeUnit.Anchor }}
        >
            {/* A combobox listbox cannot be a `select`: the input owns the focus */}
            <ul
                aria-label={c('Label').t`Email suggestions`}
                className="unstyled m-0 py-1"
                id={listboxId}
                /* eslint-disable-next-line jsx-a11y/prefer-tag-over-role */
                role="listbox"
            >
                {suggestions.suggestions.map((email, idx) => (
                    /* eslint-disable-next-line jsx-a11y/click-events-have-key-events */
                    <li
                        aria-selected={idx === activeIndex}
                        className={clsx(
                            'pass-email-suggestions--option px-4 py-2 text-ellipsis',
                            idx === activeIndex && 'is-highlighted'
                        )}
                        id={`${listboxId}-${idx}`}
                        key={email}
                        /** Keep the input focused: a blur would close the dropdown
                         * before the click had a chance to land. */
                        onMouseDown={(evt) => evt.preventDefault()}
                        onMouseEnter={() => highlight(idx)}
                        onMouseLeave={() => highlight(-1)}
                        onClick={() => select(email)}
                        /* eslint-disable-next-line jsx-a11y/prefer-tag-over-role */
                        role="option"
                    >
                        {email}
                    </li>
                ))}
            </ul>
        </Dropdown>
    );
};
