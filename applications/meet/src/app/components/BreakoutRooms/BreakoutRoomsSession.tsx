import { useRef, useState } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { InputField as InputFieldTwo } from '@proton/components/components/v2/field/InputField';
import TextAreaTwo from '@proton/components/components/v2/input/TextArea';
import useLoading from '@proton/hooks/useLoading';
import type { BreakoutSession } from '@proton/meet/utils/breakoutRooms';

import { BreakoutRoomSelect } from './BreakoutRoomSelect';
import { useBreakoutRoomsSession } from './useBreakoutRoomsSession';

// The side panel's focus trap moves a focus dropped to the body onto its fallback, so both mean no control has it
const isFocusLost = () =>
    document.activeElement === document.body || !!document.activeElement?.hasAttribute('data-focus-trap-fallback');

const focusIfFocusLost = (element: HTMLElement | null) => {
    if (element && isFocusLost()) {
        element.focus();
    }
};

interface ParticipantMoveRowProps {
    participantName: string;
    roomLabels: string[];
    roomIndex: number | null;
    onMove: (roomIndex: number | null) => Promise<void>;
    labelRef: (element: HTMLLabelElement | null) => void;
}

const ParticipantMoveRow = ({ participantName, roomLabels, roomIndex, onMove, labelRef }: ParticipantMoveRowProps) => {
    const [chosenRoomIndex, setChosenRoomIndex] = useState(roomIndex);
    const [isMoving, withMoving] = useLoading();

    return (
        <BreakoutRoomSelect
            labelRef={labelRef}
            participantName={participantName}
            roomLabels={roomLabels}
            value={chosenRoomIndex}
            onChange={setChosenRoomIndex}
            disabled={isMoving}
        >
            <Button
                className="secondary rounded-full shrink-0"
                size="small"
                aria-label={c('Action').t`Move ${participantName}`}
                disabled={chosenRoomIndex === roomIndex}
                loading={isMoving}
                onClick={() => {
                    void withMoving(onMove(chosenRoomIndex));
                }}
            >
                {c('Action').t`Move`}
            </Button>
        </BreakoutRoomSelect>
    );
};

export const BreakoutRoomsSession = ({ session }: { session: BreakoutSession }) => {
    const {
        currentRoomName,
        roomLabels,
        getRoomParticipants,
        message,
        setMessage,
        status,
        error,
        isSending,
        isClosing,
        moveParticipant,
        send,
        close,
        visitRoom,
    } = useBreakoutRoomsSession(session);
    const participantLabelsRef = useRef(new Map<string, HTMLLabelElement>());

    const renderParticipants = (roomIndex: number | null) =>
        getRoomParticipants(roomIndex).map(({ participantUuid, name }) => (
            <ParticipantMoveRow
                key={participantUuid}
                participantName={name}
                roomLabels={roomLabels}
                roomIndex={roomIndex}
                onMove={(nextRoomIndex) =>
                    moveParticipant(participantUuid, name, nextRoomIndex, () =>
                        focusIfFocusLost(participantLabelsRef.current.get(participantUuid)?.control ?? null)
                    )
                }
                labelRef={(element) => {
                    if (element) {
                        participantLabelsRef.current.set(participantUuid, element);
                    } else {
                        participantLabelsRef.current.delete(participantUuid);
                    }
                }}
            />
        ));

    return (
        <div className="flex flex-column flex-nowrap gap-4">
            {session.state === 'Closing' && <p className="m-0 color-weak">{c('Info').t`Breakout rooms are closing`}</p>}

            <div className="flex flex-column flex-nowrap gap-1">
                <div className="flex flex-nowrap items-center justify-space-between gap-2">
                    <h3 ref={focusIfFocusLost} tabIndex={-1} className="text-lg text-semibold m-0 rounded-sm">
                        {c('Label').t`Main room`}
                    </h3>
                    {currentRoomName !== null && (
                        <Button
                            className="secondary rounded-full shrink-0"
                            size="small"
                            onClick={() => visitRoom(null)}
                        >
                            {c('Action').t`Return to main room`}
                        </Button>
                    )}
                </div>
                {renderParticipants(null)}
            </div>

            {session.rooms.map(({ roomName }, roomIndex) => {
                const roomLabel = roomLabels[roomIndex];
                return (
                    <div key={roomName} className="flex flex-column flex-nowrap gap-1">
                        <div className="flex flex-nowrap items-center justify-space-between gap-2">
                            <h3 className="text-lg text-semibold m-0 text-ellipsis" title={roomLabel}>
                                {roomLabel}
                            </h3>
                            {currentRoomName === roomName ? (
                                <span className="color-weak shrink-0">{c('Info').t`You’re here`}</span>
                            ) : (
                                <Button
                                    className="secondary rounded-full shrink-0"
                                    size="small"
                                    aria-label={c('Action').t`Join ${roomLabel}`}
                                    onClick={() => visitRoom(roomName)}
                                >
                                    {c('Action').t`Join`}
                                </Button>
                            )}
                        </div>
                        {renderParticipants(roomIndex)}
                    </div>
                );
            })}

            <form
                className="flex flex-column flex-nowrap gap-2"
                onSubmit={(event) => {
                    event.preventDefault();
                    void send();
                }}
            >
                <InputFieldTwo
                    as={TextAreaTwo}
                    label={c('Label').t`Message to all rooms`}
                    value={message}
                    onValue={setMessage}
                    rows={4}
                />
                <Button
                    type="submit"
                    className="secondary rounded-full w-full"
                    disabled={!message.trim()}
                    loading={isSending}
                >
                    {c('Action').t`Send to all rooms`}
                </Button>
                <div aria-live="polite" className="color-weak">
                    {status}
                </div>
            </form>

            {error && (
                <p role="alert" className="m-0 color-danger">
                    {error}
                </p>
            )}

            {session.state === 'Open' && (
                <Button className="danger rounded-full w-full text-semibold" loading={isClosing} onClick={close}>
                    {c('Action').t`Close breakout rooms`}
                </Button>
            )}
        </div>
    );
};
