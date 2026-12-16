import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import RadioGroup from '@proton/components/components/input/RadioGroup';
import { InputField as InputFieldTwo } from '@proton/components/components/v2/field/InputField';
import type { BreakoutDraft } from '@proton/meet/store/slices/breakoutRoomsSlice';
import { MAX_BREAKOUT_ROOMS } from '@proton/meet/utils/breakoutRooms';

import { SettingToggle } from '../../atoms/SettingToggle/SettingToggle';
import { BreakoutRoomSelect } from './BreakoutRoomSelect';
import { useBreakoutRoomsDraft } from './useBreakoutRoomsDraft';

export const BreakoutRoomsDraft = () => {
    const {
        roomCountInput,
        labels,
        mode,
        manualRoomIndexes,
        timerInput,
        allowReturnToMain,
        roomCount,
        durationSeconds,
        roomLabels,
        participants,
        error,
        isOpening,
        updateDraft,
        changeRoomCount,
        open,
    } = useBreakoutRoomsDraft();
    const maxRooms = MAX_BREAKOUT_ROOMS;

    return (
        <form
            className="flex flex-column flex-nowrap gap-4"
            onSubmit={(event) => {
                event.preventDefault();
                void open();
            }}
        >
            <InputFieldTwo
                label={c('Label').t`Number of rooms`}
                type="number"
                min={1}
                max={MAX_BREAKOUT_ROOMS}
                value={roomCountInput}
                onValue={changeRoomCount}
                error={roomCount === null && c('Error').t`Enter a number from 1 to ${maxRooms}`}
            />

            {labels.map((label, index) => {
                const roomNumber = index + 1;
                return (
                    <InputFieldTwo
                        key={index}
                        label={c('Label').t`Room ${roomNumber} name`}
                        value={label}
                        maxLength={64}
                        onValue={(value: string) =>
                            updateDraft({ labels: labels.map((item, i) => (i === index ? value : item)) })
                        }
                    />
                );
            })}

            <fieldset className="m-0 p-0 border-none">
                <legend className="text-semibold mb-2">{c('Label').t`Assignment`}</legend>
                <RadioGroup<BreakoutDraft['mode']>
                    name="breakout-assignment-mode"
                    value={mode}
                    onChange={(value) => updateDraft({ mode: value })}
                    options={[
                        { value: 'automatic', label: c('Label').t`Automatic` },
                        { value: 'manual', label: c('Label').t`Manual` },
                    ]}
                />
                {mode === 'automatic' ? (
                    <p className="m-0 color-weak text-sm">
                        {c('Info').t`Participants are spread evenly across the rooms.`}
                    </p>
                ) : (
                    participants.map(({ participantUuid, name }) => (
                        <BreakoutRoomSelect
                            key={participantUuid}
                            participantName={name}
                            roomLabels={roomLabels}
                            value={manualRoomIndexes[participantUuid] ?? null}
                            onChange={(roomIndex) =>
                                updateDraft({
                                    manualRoomIndexes: { ...manualRoomIndexes, [participantUuid]: roomIndex },
                                })
                            }
                        />
                    ))
                )}
            </fieldset>

            <InputFieldTwo
                label={c('Label').t`Timer in minutes`}
                hint={c('Info').t`Optional`}
                type="number"
                min={1}
                value={timerInput}
                onValue={(value: string) => updateDraft({ timerInput: value })}
                error={
                    durationSeconds === undefined && c('Error').t`Enter a whole number of minutes, or leave it empty`
                }
            />

            <SettingToggle
                id="breakout-allow-return"
                label={c('Label').t`Allow participants to return to the main room`}
                ariaLabel={c('Label').t`Allow participants to return to the main room`}
                checked={allowReturnToMain}
                onChange={() => updateDraft({ allowReturnToMain: !allowReturnToMain })}
            />

            {error && (
                <p role="alert" className="m-0 color-danger">
                    {error}
                </p>
            )}

            <Button
                type="submit"
                className="primary rounded-full w-full text-semibold"
                disabled={roomCount === null || durationSeconds === undefined}
                loading={isOpening}
            >
                {c('Action').t`Open breakout rooms`}
            </Button>
        </form>
    );
};
