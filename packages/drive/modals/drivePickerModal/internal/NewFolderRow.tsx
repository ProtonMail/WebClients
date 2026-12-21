import { type KeyboardEvent, useState } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { Input } from '@proton/atoms/Input/Input';
import { MimeFolder } from '@proton/file-icons/icons/MimeFolder';
import { IcCross } from '@proton/icons/icons/IcCross';
import clsx from '@proton/utils/clsx';

import { getDefaultNewFolderName } from './labels';

type Props = {
    isCreating: boolean;
    /** The error of a name, or nothing when it is valid. */
    getNameError: (name: string) => string | undefined;
    onCreate: (name: string) => void;
    onCancel: () => void;
    isPhone?: boolean;
};

/** Names a new folder inline, above the list, as in the Figma. Enter creates it, Escape cancels. */
export const NewFolderRow = ({ isCreating, getNameError, onCreate, onCancel, isPhone }: Props) => {
    const [name, setName] = useState(getDefaultNewFolderName);
    const error = getNameError(name);

    const onKeyDown = (event: KeyboardEvent) => {
        if (event.key === 'Escape') {
            // Cancels the naming only, not the whole picker.
            event.stopPropagation();
            onCancel();
        }
    };

    return (
        <form
            className={clsx(
                'flex flex-nowrap items-center gap-3 border-bottom border-weak',
                isPhone ? 'bg-weak px-4 py-3' : 'px-3 py-2'
            )}
            onSubmit={(event) => {
                event.preventDefault();
                if (!error) {
                    onCreate(name);
                }
            }}
        >
            <MimeFolder size={isPhone ? 5 : 4} className="shrink-0" />
            <div className="flex-1 min-w-0">
                <Input
                    autoFocus
                    // The design selects the default name, so typing replaces it.
                    onFocus={(event) => event.target.select()}
                    value={name}
                    error={error}
                    disabled={isCreating}
                    aria-label={c('Label').t`Folder name`}
                    onChange={(event) => setName(event.target.value)}
                    onKeyDown={onKeyDown}
                />
                {error && <div className="text-sm color-danger mt-1">{error}</div>}
            </div>
            {isPhone ? (
                <>
                    <Button type="submit" shape="ghost" color="norm" className="text-semibold" loading={isCreating}>
                        {c('Action').t`Create`}
                    </Button>
                    <Button icon shape="ghost" size="small" onClick={onCancel} disabled={isCreating}>
                        <IcCross alt={c('Action').t`Cancel`} />
                    </Button>
                </>
            ) : (
                <div className="flex flex-nowrap gap-2 shrink-0">
                    <Button shape="solid" color="weak" onClick={onCancel} disabled={isCreating}>
                        {c('Action').t`Cancel`}
                    </Button>
                    <Button type="submit" color="norm" loading={isCreating}>
                        {c('Action').t`Create`}
                    </Button>
                </div>
            )}
        </form>
    );
};
