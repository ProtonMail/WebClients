import { getPictureInPictureTiles } from './getPictureInPictureTiles';

const local = { identity: 'local', isLocal: true };
const createRemote = (identity: string) => ({ identity, isLocal: false });

const getIdentities = (participants: { identity: string }[]) => participants.map(({ identity }) => identity);

describe('getPictureInPictureTiles', () => {
    it('puts the latest speaker first and keeps the call order for the others', () => {
        const participants = [local, createRemote('alice'), createRemote('bob')];

        const { speaker, others, hiddenCount } = getPictureInPictureTiles({
            participants,
            speakerIdentity: 'bob',
            selfView: true,
            isScreenShare: false,
        });

        expect(speaker?.identity).toBe('bob');
        expect(getIdentities(others)).toEqual(['local', 'alice']);
        expect(hiddenCount).toBe(0);
    });

    it('falls back to the first remote participant when no one has spoken', () => {
        const { speaker, others } = getPictureInPictureTiles({
            participants: [local, createRemote('alice'), createRemote('bob')],
            speakerIdentity: null,
            selfView: true,
            isScreenShare: false,
        });

        expect(speaker?.identity).toBe('alice');
        expect(getIdentities(others)).toEqual(['local', 'bob']);
    });

    it('falls back to the first remote participant when the latest speaker has left', () => {
        const { speaker } = getPictureInPictureTiles({
            participants: [local, createRemote('alice')],
            speakerIdentity: 'gone',
            selfView: true,
            isScreenShare: false,
        });

        expect(speaker?.identity).toBe('alice');
    });

    it('shows the local participant alone in the call', () => {
        const { speaker, others, hiddenCount } = getPictureInPictureTiles({
            participants: [local],
            speakerIdentity: null,
            selfView: true,
            isScreenShare: false,
        });

        expect(speaker?.identity).toBe('local');
        expect(others).toEqual([]);
        expect(hiddenCount).toBe(0);
    });

    it('shows everyone when exactly the maximum is in the call', () => {
        const { others, hiddenCount } = getPictureInPictureTiles({
            participants: [local, createRemote('alice'), createRemote('bob'), createRemote('carol')],
            speakerIdentity: 'alice',
            selfView: true,
            isScreenShare: false,
        });

        expect(getIdentities(others)).toEqual(['local', 'bob', 'carol']);
        expect(hiddenCount).toBe(0);
    });

    it('gives the last slot to the count of people not shown when more are in the call', () => {
        const participants = [local, ...['alice', 'bob', 'carol', 'dan', 'erin', 'frank', 'grace'].map(createRemote)];

        const { speaker, others, hiddenCount } = getPictureInPictureTiles({
            participants,
            speakerIdentity: 'carol',
            selfView: true,
            isScreenShare: false,
        });

        expect(speaker?.identity).toBe('carol');
        expect(getIdentities(others)).toEqual(['local', 'alice']);
        expect(hiddenCount).toBe(5);
    });

    it('leaves the local participant out while self view is off, like the call', () => {
        const { speaker, others, hiddenCount } = getPictureInPictureTiles({
            participants: [local, createRemote('alice'), createRemote('bob')],
            speakerIdentity: 'bob',
            selfView: false,
            isScreenShare: false,
        });

        expect(speaker?.identity).toBe('bob');
        expect(getIdentities(others)).toEqual(['alice']);
        expect(hiddenCount).toBe(0);
    });

    it('shows the local participant alone in the call even while self view is off, like the call', () => {
        const { speaker } = getPictureInPictureTiles({
            participants: [local],
            speakerIdentity: null,
            selfView: false,
            isScreenShare: false,
        });

        expect(speaker?.identity).toBe('local');
    });

    describe('while someone shares', () => {
        const participants = [local, ...['alice', 'bob', 'carol'].map(createRemote)];

        it('shows the speaker, one person and the count of the others when more people are in the call than fit', () => {
            const { speaker, others, hiddenCount } = getPictureInPictureTiles({
                participants,
                speakerIdentity: 'bob',
                selfView: true,
                isScreenShare: true,
            });

            expect(speaker?.identity).toBe('bob');
            expect(getIdentities(others)).toEqual(['local']);
            expect(hiddenCount).toBe(2);
        });

        it('shows everyone when the speaker and two people are in the call', () => {
            const { speaker, others, hiddenCount } = getPictureInPictureTiles({
                participants: participants.slice(0, 3),
                speakerIdentity: 'bob',
                selfView: true,
                isScreenShare: true,
            });

            expect(speaker?.identity).toBe('bob');
            expect(getIdentities(others)).toEqual(['local', 'alice']);
            expect(hiddenCount).toBe(0);
        });
    });
});
