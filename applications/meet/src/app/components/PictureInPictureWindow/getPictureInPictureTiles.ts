const MAX_PEOPLE = 4;

interface TileParticipant {
    identity: string;
    isLocal: boolean;
}

interface PictureInPictureTilesParameters<T extends TileParticipant> {
    participants: T[];
    speakerIdentity: string | null;
    selfView: boolean;
}

export const getPictureInPictureTiles = <T extends TileParticipant>({
    participants: sortedParticipants,
    speakerIdentity,
    selfView,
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
    const othersShownCount = participants.length > MAX_PEOPLE ? MAX_PEOPLE - 2 : everyoneElse.length;
    const others = everyoneElse.slice(0, othersShownCount);

    return { speaker, others, hiddenCount: everyoneElse.length - others.length };
};
