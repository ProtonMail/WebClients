import type { Ref } from 'react';

import { c } from 'ttag';

import { Kbd } from '@proton/atoms/Kbd/Kbd';
import { Vr } from '@proton/atoms/Vr/Vr';
import { DropdownSizeUnit } from '@proton/components/components/dropdown/utils';
import { IcFolderArrowIn } from '@proton/icons/icons/IcFolderArrowIn';
import { IcTag } from '@proton/icons/icons/IcTag';
import { useMailSettings } from '@proton/mail/store/mailSettings/hooks';

import { isConversationMode } from '../../../helpers/mailSettings';
import { useSelectAll } from '../../../hooks/useSelectAll';
import { selectLabelID } from '../../../store/elements/elementsSelectors';
import { useMailSelector } from '../../../store/hooks';
import LabelDropdown, { labelDropdownContentProps } from '../../dropdown/LabelDropdown';
import MoveDropdown, { moveDropdownContentProps } from '../../dropdown/MoveDropdown';
import ToolbarDropdown from '../ToolbarDropdown';

interface Props {
    selectedIDs: string[];
    labelDropdownToggleRef: Ref<() => void>;
    moveDropdownToggleRef: Ref<() => void>;
    onCheckAll?: (check: boolean) => void;
}

const LabelsAndFolders = ({ selectedIDs, labelDropdownToggleRef, moveDropdownToggleRef, onCheckAll }: Props) => {
    const labelID = useMailSelector(selectLabelID);
    const [mailSettings] = useMailSettings();
    const { selectAll } = useSelectAll({ labelID });

    if (!selectedIDs.length) {
        return null;
    }

    const titleMove = mailSettings.Shortcuts ? (
        <>
            {c('Title').t`Move to`}
            <br />
            <Kbd shortcut="M" />
        </>
    ) : (
        c('Title').t`Move to`
    );

    const titleLabel = mailSettings.Shortcuts ? (
        <>
            {c('Title').t`Label as`}
            <br />
            <Kbd shortcut="L" />
        </>
    ) : (
        c('Title').t`Label as`
    );

    return (
        <>
            <Vr />
            <ToolbarDropdown
                autoClose={false}
                dropdownSize={{ maxWidth: '22em', maxHeight: DropdownSizeUnit.Viewport }}
                disabled={!selectedIDs || !selectedIDs.length}
                content={<IcFolderArrowIn className="toolbar-icon" />}
                dropDownClassName="move-dropdown"
                className="move-dropdown-button"
                title={titleMove}
                data-testid="toolbar:moveto"
                externalToggleRef={moveDropdownToggleRef}
                hasCaret={false}
            >
                {{
                    contentProps: moveDropdownContentProps,
                    render: ({ onClose, onLock }) => (
                        <MoveDropdown
                            labelID={labelID}
                            selectedIDs={selectedIDs}
                            onClose={onClose}
                            onLock={onLock}
                            isMessage={!isConversationMode(labelID, mailSettings)}
                            selectAll={selectAll}
                            onCheckAll={onCheckAll}
                        />
                    ),
                }}
            </ToolbarDropdown>
            <ToolbarDropdown
                autoClose={false}
                dropdownSize={{ maxWidth: '22em', maxHeight: DropdownSizeUnit.Viewport }}
                disabled={!selectedIDs || !selectedIDs.length}
                content={<IcTag className="toolbar-icon" />}
                dropDownClassName="label-dropdown"
                className="label-dropdown-button"
                title={titleLabel}
                data-testid="toolbar:labelas"
                externalToggleRef={labelDropdownToggleRef}
                hasCaret={false}
            >
                {{
                    contentProps: labelDropdownContentProps,
                    render: ({ onClose, onLock }) => (
                        <LabelDropdown
                            labelID={labelID}
                            selectedIDs={selectedIDs}
                            onClose={onClose}
                            onLock={onLock}
                            selectAll={selectAll}
                            onCheckAll={onCheckAll}
                        />
                    ),
                }}
            </ToolbarDropdown>
        </>
    );
};

export default LabelsAndFolders;
