import type { Participant } from 'livekit-client';

import { IcMeetMicrophoneOff } from '@proton/icons/icons/IcMeetMicrophoneOff';

import { SpeakingIndicator } from '../../../../../atoms/SpeakingIndicator';
import { AUDIO_ICON_SIZE, ICON_SIZE_BY_CIRCLE, INDICATOR_SIZE_BY_SIZE } from './constants';

interface Props {
    participant: Participant;
    isMicrophoneOn: boolean;
    isSpeaking: boolean;
    viewSize: keyof typeof INDICATOR_SIZE_BY_SIZE;
}

export const MicrophoneStatus = ({ participant, isMicrophoneOn, isSpeaking, viewSize }: Props) =>
    isMicrophoneOn ? (
        <SpeakingIndicator
            size={INDICATOR_SIZE_BY_SIZE[viewSize]}
            participant={participant}
            stopped={!isSpeaking}
            seeThrough
        />
    ) : (
        <div
            aria-hidden="true"
            className="meet-see-through color-norm user-select-none flex items-center justify-center w-custom h-custom rounded-full"
            style={{
                '--w-custom': AUDIO_ICON_SIZE[viewSize],
                '--h-custom': AUDIO_ICON_SIZE[viewSize],
            }}
        >
            <IcMeetMicrophoneOff size={ICON_SIZE_BY_CIRCLE[INDICATOR_SIZE_BY_SIZE[viewSize]]} />
        </div>
    );
