import { type KeyboardEvent, useId } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { Popper } from '@proton/atoms/Popper/Popper';
import { usePopper } from '@proton/atoms/Popper/usePopper';
import { useMeetSelector } from '@proton/meet/store/hooks';
import { selectParticipantName } from '@proton/meet/store/slices/participants/participantsSlice';

import { CloseButton } from '../../atoms/CloseButton/CloseButton';

import './WhiteboardStartedPopup.scss';

// The caret reaches 17px below the popup, so its tip ends 8px above the button.
const POPUP_OFFSET = 25;

interface Props {
    anchorElement: HTMLElement;
    identity: string;
    onView: () => void;
    onClose: () => void;
}

export const WhiteboardStartedPopup = ({ anchorElement, identity, onView, onClose }: Props) => {
    const name = useMeetSelector((state) => selectParticipantName(state, identity));
    const textId = useId();
    const { floating, position } = usePopper({
        reference: { mode: 'element', value: anchorElement },
        isOpen: true,
        originalPlacement: 'top',
        availablePlacements: ['top'],
        offset: POPUP_OFFSET,
    });

    const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
        if (event.key !== 'Escape') {
            return;
        }
        event.preventDefault();
        onClose();
    };

    const participantName = (
        <span key="participant-name" className="color-norm">
            {name}
        </span>
    );

    return (
        <Popper
            divRef={floating}
            isOpen
            role="dialog"
            aria-labelledby={textId}
            className="whiteboard-started-popup fixed z-up meet-radius flex flex-nowrap items-center gap-3 py-3 pr-3 pl-4 w-fit-content max-w-custom"
            style={{ ...position, '--max-w-custom': '26.25rem' }}
            onKeyDown={handleKeyDown}
        >
            <p id={textId} className="m-0 color-weak meet-font-weight">
                {name
                    ? // translator: popup shown when another participant starts the meeting's whiteboard, ${participantName} is their display name, e.g. "Marina Norbert started the whiteboard"
                      c('Info').jt`${participantName} started the whiteboard`
                    : c('Info').t`A participant started the whiteboard`}
            </p>
            <Button className="secondary rounded-full shrink-0 text-semibold" onClick={onView}>
                {c('Action').t`View`}
            </Button>
            <CloseButton onClose={onClose} />
            <div className="whiteboard-started-popup-caret" />
        </Popper>
    );
};
