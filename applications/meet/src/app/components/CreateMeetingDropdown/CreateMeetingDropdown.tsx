import { c } from 'ttag';

import { Dropdown } from '@proton/atoms/Dropdown/Dropdown';
import { DropdownButton } from '@proton/atoms/Dropdown/DropdownButton';
import { DropdownMenu } from '@proton/atoms/Dropdown/DropdownMenu';
import { DropdownMenuButton } from '@proton/atoms/Dropdown/DropdownMenuButton';
import { DropdownSizeUnit } from '@proton/atoms/Dropdown/utils';
import { usePopperAnchor } from '@proton/atoms/Popper/usePopperAnchor';
import useActiveBreakpoint from '@proton/components/hooks/useActiveBreakpoint';
import { IcPlus } from '@proton/icons/icons/IcPlus';
import clsx from '@proton/utils/clsx';

import './CreateMeetingDropdown.scss';

interface CreateMeetingDropdownProps {
    onScheduleClick: () => void;
    onStartMeetingClick: () => void;
    onCreateRoomClick: () => void;
    className?: string;
}

export const CreateMeetingDropdown = ({
    onScheduleClick,
    onStartMeetingClick,
    onCreateRoomClick,
    className,
}: CreateMeetingDropdownProps) => {
    const { anchorRef, isOpen, toggle, close } = usePopperAnchor<HTMLButtonElement>();
    const isNarrow = useActiveBreakpoint().viewportWidth['<=small'];

    return (
        <>
            <DropdownButton
                ref={anchorRef}
                isOpen={isOpen}
                onClick={toggle}
                hasCaret={false}
                shape="ghost"
                className={clsx(
                    className,
                    'rounded-full border-none flex items-center justify-center primary text-rg pl-5 pr-6 py-4'
                )}
                size="large"
                aria-haspopup="menu"
            >
                <span className="inline-flex items-center mx-2">
                    <IcPlus size={4} className="shrink-0 mr-2" />
                    {c('Action').t`Create meeting`}
                </span>
            </DropdownButton>
            <Dropdown
                isOpen={isOpen}
                anchorRef={anchorRef}
                onClose={close}
                adaptiveForTouchScreens={false}
                size={isNarrow ? { width: DropdownSizeUnit.Anchor, maxWidth: DropdownSizeUnit.Viewport } : undefined}
                className={clsx(
                    'create-meeting-dropdown meet-radius',
                    isNarrow && 'create-meeting-dropdown--toggle-width'
                )}
                role="menu"
                aria-label={c('Label').t`Create meeting options`}
            >
                <DropdownMenu className="flex flex-column items-start p-2 flex-nowrap meet-radius">
                    <DropdownMenuButton
                        className="create-meeting-dropdown-menu text-left flex flex-nowrap items-center gap-2 border-none shrink-0"
                        liClassName="w-full"
                        role="menuitem"
                        onClick={() => onStartMeetingClick()}
                    >
                        {c('Action').t`Start an instant meeting`}
                    </DropdownMenuButton>
                    <DropdownMenuButton
                        className="create-meeting-dropdown-menu text-left flex flex-nowrap items-center gap-2 border-none shrink-0"
                        liClassName="w-full"
                        role="menuitem"
                        onClick={() => onScheduleClick()}
                    >
                        {c('Action').t`Schedule a meeting`}
                    </DropdownMenuButton>
                    <DropdownMenuButton
                        className="create-meeting-dropdown-menu text-left flex flex-nowrap items-center gap-2 border-none shrink-0"
                        liClassName="w-full"
                        role="menuitem"
                        onClick={() => onCreateRoomClick()}
                    >
                        {c('Action').t`Create a room`}
                    </DropdownMenuButton>
                </DropdownMenu>
            </Dropdown>
        </>
    );
};
