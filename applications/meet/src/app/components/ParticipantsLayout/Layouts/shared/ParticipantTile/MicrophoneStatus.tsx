import type { Participant } from 'livekit-client';

import { IcMeetMicrophoneOff } from '@proton/icons/icons/IcMeetMicrophoneOff';

import { SpeakingIndicator } from '../../../../../atoms/SpeakingIndicator';
import { AUDIO_ICON_SIZE, INDICATOR_SIZE_BY_SIZE } from './constants';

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
            opacity
        />
    ) : (
        <div
            aria-hidden="true"
            className="user-select-none flex items-center justify-center w-custom h-custom bg-weak rounded-full"
            style={{
                '--w-custom': AUDIO_ICON_SIZE[viewSize],
                '--h-custom': AUDIO_ICON_SIZE[viewSize],
                opacity: 0.8,
            }}
        >
            <IcMeetMicrophoneOff size={viewSize === 'large' ? 4 : 3} />
        </div>
    );
