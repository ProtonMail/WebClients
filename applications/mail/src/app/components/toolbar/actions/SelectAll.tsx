import { c } from 'ttag';

import { Tooltip } from '@proton/atoms/Tooltip/Tooltip';
import DropdownMenu from '@proton/components/components/dropdown/DropdownMenu';
import DropdownMenuButton from '@proton/components/components/dropdown/DropdownMenuButton';
import Checkbox from '@proton/components/components/input/Checkbox';
import { IcCheckmarkTriple } from '@proton/icons/icons/IcCheckmarkTriple';
import { IcEnvelopeDot } from '@proton/icons/icons/IcEnvelopeDot';
import { IcEnvelopeOpen } from '@proton/icons/icons/IcEnvelopeOpen';
import { IcStar } from '@proton/icons/icons/IcStar';
import { IcStarFilled } from '@proton/icons/icons/IcStarFilled';

import { isStarred, isUnread } from '../../../helpers/elements';
import { useGetElementsFromIDs } from '../../../hooks/mailbox/useElements';
import { useSelectAll } from '../../../hooks/useSelectAll';
import { selectLabelID } from '../../../store/elements/elementsSelectors';
import { useMailSelector } from '../../../store/hooks';
import ToolbarDropdown from '../ToolbarDropdown';

interface Props {
    loading?: boolean;
    disabled?: boolean;
    elementIDs: string[];
    checkedIDs: string[];
    onCheck: (IDs: string[], checked: boolean, replace: boolean) => void;
}

const SelectAll = ({ loading, disabled, elementIDs, checkedIDs, onCheck }: Props) => {
    const labelID = useMailSelector(selectLabelID);
    const getElementsFromIDs = useGetElementsFromIDs();
    const { selectAll, setSelectAll } = useSelectAll({ labelID });

    const checked = elementIDs.length ? elementIDs.length === checkedIDs.length : false;

    const indeterminate = elementIDs.length ? checkedIDs.length > 0 && elementIDs.length !== checkedIDs.length : false;

    const handleAll = (checked: boolean) => () => {
        if (selectAll && !checked) {
            setSelectAll(false);
        }
        onCheck(elementIDs, checked, true);
    };

    const handleRead = (read: boolean) => () =>
        onCheck(
            getElementsFromIDs(elementIDs)
                .filter((element) => read === !isUnread(element, labelID))
                .map(({ ID = '' }) => ID),
            true,
            true
        );

    const handleStarred = (starred: boolean) => () =>
        onCheck(
            getElementsFromIDs(elementIDs)
                .filter((element) => starred === isStarred(element))
                .map(({ ID = '' }) => ID),
            true,
            true
        );

    return (
        <div className="flex flex-nowrap shrink-0 select-all-wrapper rounded pl-1.5 p-1 m-auto">
            <Tooltip
                title={checked ? c('Action').t`Deselect all messages` : c('Action').t`Select all messages`}
                originalPlacement="bottom-start"
            >
                <span className="select-all-container flex pl-1 md:pl-0">
                    <Checkbox
                        className="select-all"
                        checked={checked}
                        indeterminate={indeterminate}
                        id="idSelectAll"
                        disabled={disabled || loading}
                        onChange={({ target }) => handleAll(target.checked)()}
                        data-testid="toolbar:select-all-checkbox"
                    >
                        <span className="sr-only">
                            {checked ? c('Action').t`Deselect all messages` : c('Action').t`Select all messages`}
                        </span>
                    </Checkbox>
                </span>
            </Tooltip>
            <ToolbarDropdown
                disabled={disabled || loading}
                title={c('Title').t`More selections`}
                data-testid="toolbar:select-all-dropdown"
                className="toolbar-button--dropdown-more-selections"
            >
                {{
                    render: () => (
                        <DropdownMenu>
                            <DropdownMenuButton
                                className="flex items-center text-left"
                                onClick={handleAll(true)}
                                data-testid="toolbar:select-all"
                            >
                                <IcCheckmarkTriple className="mr-2" />
                                {c('Action').t`Select All`}
                            </DropdownMenuButton>
                            <DropdownMenuButton
                                className="flex items-center text-left"
                                onClick={handleRead(true)}
                                data-testid="toolbar:all-read"
                            >
                                <IcEnvelopeOpen className="mr-2" />
                                {c('Action').t`All Read`}
                            </DropdownMenuButton>
                            <DropdownMenuButton
                                className="flex items-center text-left"
                                onClick={handleRead(false)}
                                data-testid="toolbar:all-unread"
                            >
                                <IcEnvelopeDot className="mr-2" />
                                {c('Action').t`All Unread`}
                            </DropdownMenuButton>
                            <DropdownMenuButton
                                className="flex items-center text-left"
                                onClick={handleStarred(true)}
                                data-testid="toolbar:all-starred"
                            >
                                <IcStarFilled className="mr-2" />
                                {c('Action').t`All Starred`}
                            </DropdownMenuButton>
                            <DropdownMenuButton
                                className="flex items-center text-left"
                                onClick={handleStarred(false)}
                                data-testid="toolbar:all-unstarred"
                            >
                                <IcStar className="mr-2" />
                                {c('Action').t`All Unstarred`}
                            </DropdownMenuButton>
                        </DropdownMenu>
                    ),
                }}
            </ToolbarDropdown>
        </div>
    );
};

export default SelectAll;
