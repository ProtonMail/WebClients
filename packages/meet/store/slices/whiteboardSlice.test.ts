import { describe, expect, it } from 'vitest';

import {
    ParticipantsLayouts,
    SpotlightSources,
    layoutReducer,
    setParticipantsLayout,
    setSpotlightSource,
} from './layoutSlice';
import { setParticipantScreenShare } from './screenShareStatusSlice';
import {
    closeWhiteboard,
    openWhiteboard,
    resetWhiteboard,
    setRemoteWhiteboardBoardId,
    switchWhiteboardBoard,
    whiteboardReducer,
} from './whiteboardSlice';

const reduceWhiteboard = whiteboardReducer.whiteboard;
const reduceLayout = layoutReducer.layout;

const initialWhiteboard = reduceWhiteboard(undefined, { type: 'init' });
const initialLayout = reduceLayout(undefined, { type: 'init' });

describe('whiteboardSlice', () => {
    it('keeps the remote holders board apart from the board it holds', () => {
        const held = reduceWhiteboard(initialWhiteboard, openWhiteboard('board-a'));

        expect(reduceWhiteboard(held, setRemoteWhiteboardBoardId('board-b'))).toEqual({
            remoteBoardId: 'board-b',
            openBoardId: 'board-a',
        });
    });

    it('keeps the remote holders board on close', () => {
        const following = reduceWhiteboard(initialWhiteboard, setRemoteWhiteboardBoardId('board-a'));
        const held = reduceWhiteboard(following, openWhiteboard('board-a'));

        expect(reduceWhiteboard(held, closeWhiteboard())).toEqual({ remoteBoardId: 'board-a', openBoardId: null });
    });

    it('switches the board it holds to another one', () => {
        const held = reduceWhiteboard(initialWhiteboard, openWhiteboard('board-b'));

        expect(reduceWhiteboard(held, switchWhiteboardBoard('board-a')).openBoardId).toBe('board-a');
    });

    it('resets to no board', () => {
        const following = reduceWhiteboard(initialWhiteboard, setRemoteWhiteboardBoardId('board-a'));
        const held = reduceWhiteboard(following, openWhiteboard('board-a'));

        expect(reduceWhiteboard(held, resetWhiteboard())).toEqual({ remoteBoardId: null, openBoardId: null });
    });
});

describe('layoutSlice whiteboard spotlight', () => {
    it('opening the board spotlights it in the speaker layout', () => {
        const state = reduceLayout(initialLayout, openWhiteboard('board-a'));

        expect(state.spotlightSource).toBe(SpotlightSources.Whiteboard);
        expect(state.participantsLayout).toBe(ParticipantsLayouts.Speaker);
    });

    it.each([
        ['shown', SpotlightSources.Whiteboard],
        ['hidden behind a screen share', SpotlightSources.ScreenShare],
    ])('switching a board %s leaves the spotlight and layout as they are', (_, spotlightSource) => {
        const opened = reduceLayout(initialLayout, openWhiteboard('board-b'));
        const before = reduceLayout(opened, setSpotlightSource(spotlightSource));

        expect(reduceLayout(before, switchWhiteboardBoard('board-a'))).toEqual(before);
    });

    it('closing the board moves a whiteboard spotlight back to the active speaker', () => {
        const shown = reduceLayout(initialLayout, openWhiteboard('board-a'));

        expect(reduceLayout(shown, closeWhiteboard()).spotlightSource).toBe(SpotlightSources.ActiveSpeaker);
    });

    it('closing the board leaves a screen share spotlight alone', () => {
        const opened = reduceLayout(initialLayout, openWhiteboard('board-a'));
        const screenShare = reduceLayout(opened, setSpotlightSource(SpotlightSources.ScreenShare));

        expect(reduceLayout(screenShare, closeWhiteboard()).spotlightSource).toBe(SpotlightSources.ScreenShare);
    });

    it('a screen share that stops leaves a whiteboard spotlight alone', () => {
        const sharing = reduceLayout(initialLayout, setParticipantScreenShare('remote'));
        const whiteboardShown = reduceLayout(sharing, openWhiteboard('board-a'));

        expect(reduceLayout(whiteboardShown, setParticipantScreenShare(null)).spotlightSource).toBe(
            SpotlightSources.Whiteboard
        );
    });

    it('a screen share that stops still moves a screen share spotlight back to the active speaker', () => {
        const sharing = reduceLayout(initialLayout, setParticipantScreenShare('remote'));

        expect(reduceLayout(sharing, setParticipantScreenShare(null)).spotlightSource).toBe(
            SpotlightSources.ActiveSpeaker
        );
    });

    it('closing the board returns a gallery user to the gallery', () => {
        const shown = reduceLayout(initialLayout, openWhiteboard('board-a'));

        expect(reduceLayout(shown, closeWhiteboard()).participantsLayout).toBe(ParticipantsLayouts.Gallery);
    });

    it('a board opened and closed during a screen share still returns to the gallery when the share stops', () => {
        const sharing = reduceLayout(initialLayout, setParticipantScreenShare('remote'));
        const shown = reduceLayout(sharing, openWhiteboard('board-a'));
        const closed = reduceLayout(shown, closeWhiteboard());

        expect(reduceLayout(closed, setParticipantScreenShare(null)).participantsLayout).toBe(
            ParticipantsLayouts.Gallery
        );
    });

    it('a layout the user picks while the board is shown is kept on close', () => {
        const shown = reduceLayout(initialLayout, openWhiteboard('board-a'));
        const picked = reduceLayout(shown, setParticipantsLayout(ParticipantsLayouts.Speaker));

        expect(reduceLayout(picked, closeWhiteboard()).participantsLayout).toBe(ParticipantsLayouts.Speaker);
    });
});

describe('layoutSlice layout after the board closes', () => {
    const galleryWithNoBoard = initialLayout;
    const boardInSpotlightWithSavedLayout = reduceLayout(galleryWithNoBoard, openWhiteboard('board-a'));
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
        openWhiteboard: [openWhiteboard('board-a')],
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

        ['boardOpenWithAnotherSpotlight', 'showWhiteboard', Speaker],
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
