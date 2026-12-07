import { describe, expect, it } from 'vitest';

import {
    ParticipantsLayouts,
    SpotlightSources,
    layoutReducer,
    resetLayout,
    setParticipantsLayout,
    setSpotlightSource,
} from './layoutSlice';
import { setParticipantScreenShare } from './screenShareStatusSlice';
import { closeWhiteboard, openWhiteboard } from './whiteboardSlice';

const reduceLayout = layoutReducer.layout;
const initialLayout = reduceLayout(undefined, { type: 'init' });

type LayoutAction = Parameters<typeof reduceLayout>[1];

const play = (state: ReturnType<typeof reduceLayout>, ...actions: LayoutAction[]) =>
    actions.reduce(reduceLayout, state);

const shareStarts = setParticipantScreenShare('remote');
const shareStops = setParticipantScreenShare(null);

describe('layoutSlice whiteboard spotlight', () => {
    it('opening the board spotlights it in the speaker layout', () => {
        const state = reduceLayout(initialLayout, openWhiteboard());

        expect(state.spotlightSource).toBe(SpotlightSources.Whiteboard);
        expect(state.participantsLayout).toBe(ParticipantsLayouts.Speaker);
    });

    it('closing the board moves a whiteboard spotlight back to the active speaker', () => {
        const shown = reduceLayout(initialLayout, openWhiteboard());

        expect(reduceLayout(shown, closeWhiteboard()).spotlightSource).toBe(SpotlightSources.ActiveSpeaker);
    });

    it('closing the board leaves a screen share spotlight alone', () => {
        const opened = reduceLayout(initialLayout, openWhiteboard());
        const screenShare = reduceLayout(opened, setSpotlightSource(SpotlightSources.ScreenShare));

        expect(reduceLayout(screenShare, closeWhiteboard()).spotlightSource).toBe(SpotlightSources.ScreenShare);
    });

    it('a screen share that stops still moves a screen share spotlight back to the active speaker', () => {
        const sharing = reduceLayout(initialLayout, setParticipantScreenShare('remote'));

        expect(reduceLayout(sharing, setParticipantScreenShare(null)).spotlightSource).toBe(
            SpotlightSources.ActiveSpeaker
        );
    });

    it('closing the board returns a gallery user to the gallery', () => {
        const shown = reduceLayout(initialLayout, openWhiteboard());

        expect(reduceLayout(shown, closeWhiteboard()).participantsLayout).toBe(ParticipantsLayouts.Gallery);
    });

    it('a board opened and closed during a screen share still returns to the gallery when the share stops', () => {
        const sharing = reduceLayout(initialLayout, setParticipantScreenShare('remote'));
        const shown = reduceLayout(sharing, openWhiteboard());
        const closed = reduceLayout(shown, closeWhiteboard());

        expect(reduceLayout(closed, setParticipantScreenShare(null)).participantsLayout).toBe(
            ParticipantsLayouts.Gallery
        );
    });

    it('a layout the user picks while the board is shown is kept on close', () => {
        const shown = reduceLayout(initialLayout, openWhiteboard());
        const picked = reduceLayout(shown, setParticipantsLayout(ParticipantsLayouts.Speaker));

        expect(reduceLayout(picked, closeWhiteboard()).participantsLayout).toBe(ParticipantsLayouts.Speaker);
    });
});

describe('layoutSlice layout after the board closes', () => {
    const galleryWithNoBoard = initialLayout;
    const boardInSpotlightWithSavedLayout = reduceLayout(galleryWithNoBoard, openWhiteboard());
    const boardOpenWithAnotherSpotlight = reduceLayout(
        boardInSpotlightWithSavedLayout,
        setSpotlightSource(SpotlightSources.ActiveSpeaker)
    );
    const boardOpenInGalleryWithNothingSaved = reduceLayout(
        boardInSpotlightWithSavedLayout,
        setParticipantsLayout(ParticipantsLayouts.Gallery)
    );

    const states = {
        galleryWithNoBoard,
        boardInSpotlightWithSavedLayout,
        boardOpenWithAnotherSpotlight,
        boardOpenInGalleryWithNothingSaved,
    };

    const events = {
        openWhiteboard: [openWhiteboard()],
        showWhiteboard: [setSpotlightSource(SpotlightSources.Whiteboard)],
        spotlightActiveSpeaker: [setSpotlightSource(SpotlightSources.ActiveSpeaker)],
        pickGallery: [setParticipantsLayout(ParticipantsLayouts.Gallery)],
        pickSpeaker: [setParticipantsLayout(ParticipantsLayouts.Speaker)],
        nothing: [],
    };

    const { Gallery, Speaker } = ParticipantsLayouts;

    it.each<[keyof typeof states, keyof typeof events, ParticipantsLayouts]>([
        ['galleryWithNoBoard', 'openWhiteboard', Gallery],

        ['boardInSpotlightWithSavedLayout', 'showWhiteboard', Gallery],
        ['boardInSpotlightWithSavedLayout', 'spotlightActiveSpeaker', Speaker],
        ['boardInSpotlightWithSavedLayout', 'pickGallery', Gallery],
        ['boardInSpotlightWithSavedLayout', 'pickSpeaker', Speaker],
        ['boardInSpotlightWithSavedLayout', 'nothing', Gallery],

        ['boardOpenWithAnotherSpotlight', 'showWhiteboard', Gallery],
        ['boardOpenWithAnotherSpotlight', 'spotlightActiveSpeaker', Speaker],
        ['boardOpenWithAnotherSpotlight', 'pickGallery', Gallery],
        ['boardOpenWithAnotherSpotlight', 'nothing', Speaker],

        ['boardOpenInGalleryWithNothingSaved', 'showWhiteboard', Gallery],
        ['boardOpenInGalleryWithNothingSaved', 'spotlightActiveSpeaker', Speaker],
        ['boardOpenInGalleryWithNothingSaved', 'pickSpeaker', Speaker],
        ['boardOpenInGalleryWithNothingSaved', 'nothing', Gallery],
    ])('from %s, after %s then close, the user is in %s', (state, event, expectedLayout) => {
        const afterEvent = events[event].reduce(reduceLayout, states[state]);

        expect(reduceLayout(afterEvent, closeWhiteboard()).participantsLayout).toBe(expectedLayout);
    });
});

describe('layoutSlice whiteboard and screen share together', () => {
    it('restores the gallery after a share, a board opened during it, the share ending and the board closing', () => {
        const boardOpenDuringShare = play(initialLayout, shareStarts, openWhiteboard());

        const shareEnded = reduceLayout(boardOpenDuringShare, shareStops);
        expect(shareEnded.spotlightSource).toBe(SpotlightSources.Whiteboard);
        expect(shareEnded.participantsLayout).toBe(ParticipantsLayouts.Speaker);

        const boardClosed = reduceLayout(shareEnded, closeWhiteboard());
        expect(boardClosed).toEqual(initialLayout);

        const nextShareEnded = play(boardClosed, shareStarts, shareStops);
        expect(nextShareEnded.participantsLayout).toBe(ParticipantsLayouts.Gallery);
    });

    it('keeps the board in the spotlight through a share, then restores the gallery on close', () => {
        const shareEnded = play(initialLayout, openWhiteboard(), shareStarts, shareStops);
        expect(shareEnded.spotlightSource).toBe(SpotlightSources.Whiteboard);
        expect(shareEnded.participantsLayout).toBe(ParticipantsLayouts.Speaker);

        expect(reduceLayout(shareEnded, closeWhiteboard()).participantsLayout).toBe(ParticipantsLayouts.Gallery);
    });

    it('closing a board opened during a share puts the presentation back on stage, and its end restores the gallery', () => {
        const boardClosed = play(initialLayout, shareStarts, openWhiteboard(), closeWhiteboard());
        expect(boardClosed.spotlightSource).toBe(SpotlightSources.ScreenShare);
        expect(boardClosed.participantsLayout).toBe(ParticipantsLayouts.Speaker);

        expect(reduceLayout(boardClosed, shareStops).participantsLayout).toBe(ParticipantsLayouts.Gallery);
    });

    it('closing a board that a share covered after a layout pick gives the stage to the presentation, and its end restores the gallery', () => {
        const boardClosed = play(
            initialLayout,
            openWhiteboard(),
            setParticipantsLayout(ParticipantsLayouts.Gallery),
            shareStarts,
            setSpotlightSource(SpotlightSources.Whiteboard),
            closeWhiteboard()
        );
        expect(boardClosed.spotlightSource).toBe(SpotlightSources.ScreenShare);

        expect(reduceLayout(boardClosed, shareStops).participantsLayout).toBe(ParticipantsLayouts.Gallery);
    });

    it('showing the board again after spotlighting the screen share restores the layout from before the board on close', () => {
        const shownAgain = play(
            initialLayout,
            openWhiteboard(),
            setSpotlightSource(SpotlightSources.ScreenShare),
            setSpotlightSource(SpotlightSources.Whiteboard)
        );

        expect(reduceLayout(shownAgain, closeWhiteboard()).participantsLayout).toBe(ParticipantsLayouts.Gallery);
    });

    it('a share ending while the board is open spotlights the board, and closing it restores the layout picked before the share', () => {
        const shareEnded = play(
            initialLayout,
            openWhiteboard(),
            setParticipantsLayout(ParticipantsLayouts.Gallery),
            shareStarts,
            shareStops
        );
        expect(shareEnded.spotlightSource).toBe(SpotlightSources.Whiteboard);
        expect(shareEnded.participantsLayout).toBe(ParticipantsLayouts.Speaker);

        expect(reduceLayout(shareEnded, closeWhiteboard()).participantsLayout).toBe(ParticipantsLayouts.Gallery);
    });

    it('resetting the layout forgets the open board', () => {
        expect(play(initialLayout, shareStarts, openWhiteboard(), resetLayout())).toEqual(initialLayout);
    });
});

describe('layoutSlice someone presents while the whiteboard is on', () => {
    const boardOnStage = reduceLayout(initialLayout, openWhiteboard());
    const presentationViewedFromBoard = play(
        boardOnStage,
        shareStarts,
        setSpotlightSource(SpotlightSources.ScreenShare)
    );

    it('a share starting while the board is open but not on stage takes the stage', () => {
        const galleryWithBoardOpen = reduceLayout(boardOnStage, setParticipantsLayout(ParticipantsLayouts.Gallery));
        const shareStarted = reduceLayout(galleryWithBoardOpen, shareStarts);

        expect(shareStarted.spotlightSource).toBe(SpotlightSources.ScreenShare);
        expect(shareStarted.participantsLayout).toBe(ParticipantsLayouts.Speaker);
    });

    it('the share ending while the board is on stage moves nothing', () => {
        expect(play(boardOnStage, shareStarts, shareStops)).toEqual(boardOnStage);
    });

    it('viewing the presentation puts it on stage', () => {
        expect(presentationViewedFromBoard.spotlightSource).toBe(SpotlightSources.ScreenShare);
        expect(presentationViewedFromBoard.participantsLayout).toBe(ParticipantsLayouts.Speaker);
    });

    it('viewing the board again puts it back on stage, and closing it restores the gallery', () => {
        const boardViewedAgain = reduceLayout(
            presentationViewedFromBoard,
            setSpotlightSource(SpotlightSources.Whiteboard)
        );
        expect(boardViewedAgain.spotlightSource).toBe(SpotlightSources.Whiteboard);

        expect(play(boardViewedAgain, shareStops, closeWhiteboard()).participantsLayout).toBe(
            ParticipantsLayouts.Gallery
        );
    });

    it('the viewed presentation ending brings the board back, and closing it restores the gallery', () => {
        const shareEnded = reduceLayout(presentationViewedFromBoard, shareStops);
        expect(shareEnded.spotlightSource).toBe(SpotlightSources.Whiteboard);
        expect(shareEnded.participantsLayout).toBe(ParticipantsLayouts.Speaker);

        expect(reduceLayout(shareEnded, closeWhiteboard()).participantsLayout).toBe(ParticipantsLayouts.Gallery);
    });

    it('closing the board keeps the viewed presentation on stage, and its end restores the gallery', () => {
        const boardClosed = reduceLayout(presentationViewedFromBoard, closeWhiteboard());
        expect(boardClosed.spotlightSource).toBe(SpotlightSources.ScreenShare);
        expect(boardClosed.participantsLayout).toBe(ParticipantsLayouts.Speaker);

        const shareEnded = reduceLayout(boardClosed, shareStops);
        expect(shareEnded.spotlightSource).toBe(SpotlightSources.ActiveSpeaker);
        expect(shareEnded.participantsLayout).toBe(ParticipantsLayouts.Gallery);
    });

    it('closing the board while the active speaker is on stage does not make a later share end in the gallery', () => {
        const speakerWithBoardOpen = reduceLayout(boardOnStage, setSpotlightSource(SpotlightSources.ActiveSpeaker));
        const boardClosed = reduceLayout(speakerWithBoardOpen, closeWhiteboard());

        expect(play(boardClosed, shareStarts, shareStops).participantsLayout).toBe(ParticipantsLayouts.Speaker);
    });
});
