const MAX_PEOPLE = 4;
const MAX_PEOPLE_WHILE_SHARING = 3;

interface TileParticipant {
    identity: string;
    isLocal: boolean;
}

interface PictureInPictureTilesParameters<T extends TileParticipant> {
    participants: T[];
    speakerIdentity: string | null;
    selfView: boolean;
    isScreenShare: boolean;
}

export const getPictureInPictureTiles = <T extends TileParticipant>({
    participants: sortedParticipants,
    speakerIdentity,
    selfView,
    isScreenShare,
}: PictureInPictureTilesParameters<T>) => {
    const hidesSelfView = !selfView && sortedParticipants.length > 1;
    const participants = hidesSelfView
        ? sortedParticipants.filter((participant) => !participant.isLocal)
        : sortedParticipants;

    const speaker =
        participants.find((participant) => participant.identity === speakerIdentity) ??
        participants.find((participant) => !participant.isLocal) ??
        participants[0];

    const everyoneElse = participants.filter((participant) => participant !== speaker);
    const maxPeople = isScreenShare ? MAX_PEOPLE_WHILE_SHARING : MAX_PEOPLE;
    const othersShownCount = participants.length > maxPeople ? maxPeople - 2 : everyoneElse.length;
    const others = everyoneElse.slice(0, othersShownCount);

    return { speaker, others, hiddenCount: everyoneElse.length - others.length };
};
