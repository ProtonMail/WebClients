import { useRef } from 'react';

import { c } from 'ttag';

import { useMeetSelector } from '@proton/meet/store/hooks';
import {
    selectLocalParticipantIdentity,
    selectParticipantDecryptedNameMap,
    selectParticipantName,
} from '@proton/meet/store/slices/participants/participantsSlice';
import {
    selectSpotlightParticipantIdentity,
    selectStageSpeakerIdentities,
} from '@proton/meet/store/slices/participants/sortedParticipantsSlice';
import { selectSelfView } from '@proton/meet/store/slices/settings';
import clsx from '@proton/utils/clsx';
import isTruthy from '@proton/utils/isTruthy';

import { useParticipantsMapContext } from '../../../contexts/ParticipantsProvider/SortedParticipantsProvider';
import { useElementSize } from '../../../hooks/useElementSize';
import { useIsNarrowSpeakerLayout } from '../../../hooks/useIsNarrowSpeakerLayout';
import { GRID_GAP } from '../../../utils/calculateBestGridLayout';
import { FloatingSelfView } from './shared/FloatingSelfView/FloatingSelfView';
import { ParticipantTile } from './shared/ParticipantTile/ParticipantTile';
import { SpotlightLayout } from './shared/SpotlightLayout';

const getActiveSpeakerLabel = (spotlightParticipantName: string) =>
    c('Info').t`${spotlightParticipantName} is the active speaker`;

const WideSpeakerLayout = () => {
    const spotlightParticipantIdentity = useMeetSelector(selectSpotlightParticipantIdentity);

    const participantsMap = useParticipantsMapContext();

    const spotlightParticipant = participantsMap.get(spotlightParticipantIdentity);

    const spotlightParticipantName =
        useMeetSelector((state) => selectParticipantName(state, spotlightParticipantIdentity)) ?? '';

    return (
        <SpotlightLayout ariaLabel={getActiveSpeakerLabel(spotlightParticipantName)}>
            {spotlightParticipant && <ParticipantTile participant={spotlightParticipant} viewSize="large" />}
        </SpotlightLayout>
    );
};

const NarrowSpeakerLayout = () => {
    const stageRef = useRef<HTMLDivElement>(null);
    const stageSize = useElementSize(stageRef);

    const stageSpeakerIdentities = useMeetSelector(selectStageSpeakerIdentities);
    const localParticipantIdentity = useMeetSelector(selectLocalParticipantIdentity);
    const selfView = useMeetSelector(selectSelfView);
    const participantDecryptedNameMap = useMeetSelector(selectParticipantDecryptedNameMap);

    const participantsMap = useParticipantsMapContext();

    const stageParticipants = stageSpeakerIdentities.map((identity) => participantsMap.get(identity)).filter(isTruthy);

    const [firstSpeakerName, secondSpeakerName] = stageSpeakerIdentities.map(
        (identity) => participantDecryptedNameMap[identity] ?? ''
    );

    const ariaLabel =
        secondSpeakerName === undefined
            ? getActiveSpeakerLabel(firstSpeakerName)
            : // translator: screen reader name of the main stage when it shows two people, both variables are participant display names, e.g. "Alice and Bob are the active speakers"
              c('Info').t`${firstSpeakerName} and ${secondSpeakerName} are the active speakers`;

    const showsFloatingSelfView = selfView && !stageSpeakerIdentities.includes(localParticipantIdentity);

    return (
        <SpotlightLayout ariaLabel={ariaLabel}>
            <div
                ref={stageRef}
                tabIndex={-1}
                className={clsx(
                    'relative flex flex-nowrap w-full h-full',
                    stageSize.height > stageSize.width && 'flex-column'
                )}
                style={{ gap: `${GRID_GAP}px` }}
            >
                {stageParticipants.map((participant) => (
                    <div key={participant.identity} className="flex-1 min-w-0 min-h-0">
                        <ParticipantTile participant={participant} viewSize="large" />
                    </div>
                ))}
                {showsFloatingSelfView && <FloatingSelfView stageSize={stageSize} />}
            </div>
        </SpotlightLayout>
    );
};

export const SpeakerLayout = () => {
    const isNarrowSpeakerLayout = useIsNarrowSpeakerLayout();

    return isNarrowSpeakerLayout ? <NarrowSpeakerLayout /> : <WideSpeakerLayout />;
};
