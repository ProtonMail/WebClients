import { configureStore } from '@reduxjs/toolkit';
import { describe, expect, it } from 'vitest';

import { rootReducer } from '../../rootReducer';
import { addActiveSpeakers, selectActiveSpeakerIdentities, selectActiveSpeakerIdentity } from './participantsSlice';

const createStore = () => configureStore({ reducer: rootReducer });

describe('addActiveSpeakers', () => {
    it('has no active speaker before anyone spoke', () => {
        const store = createStore();

        expect(selectActiveSpeakerIdentities(store.getState())).toEqual([]);
        expect(selectActiveSpeakerIdentity(store.getState())).toBeNull();
    });

    it('puts the latest speaker first', () => {
        const store = createStore();

        store.dispatch(addActiveSpeakers(['alice']));
        store.dispatch(addActiveSpeakers(['bob']));

        expect(selectActiveSpeakerIdentities(store.getState())).toEqual(['bob', 'alice']);
        expect(selectActiveSpeakerIdentity(store.getState())).toBe('bob');
    });

    it('moves a speaker who speaks again to the front without listing them twice', () => {
        const store = createStore();

        store.dispatch(addActiveSpeakers(['alice']));
        store.dispatch(addActiveSpeakers(['bob']));
        store.dispatch(addActiveSpeakers(['alice']));

        expect(selectActiveSpeakerIdentities(store.getState())).toEqual(['alice', 'bob']);
    });

    it('keeps every speaker, most recent first', () => {
        const store = createStore();

        store.dispatch(addActiveSpeakers(['alice']));
        store.dispatch(addActiveSpeakers(['bob']));
        store.dispatch(addActiveSpeakers(['carol']));

        expect(selectActiveSpeakerIdentities(store.getState())).toEqual(['carol', 'bob', 'alice']);
    });

    it('keeps the loudest of several simultaneous speakers first', () => {
        const store = createStore();

        store.dispatch(addActiveSpeakers(['alice']));
        store.dispatch(addActiveSpeakers(['carol', 'bob', 'dave']));

        expect(selectActiveSpeakerIdentities(store.getState())).toEqual(['carol', 'bob', 'dave', 'alice']);
        expect(selectActiveSpeakerIdentity(store.getState())).toBe('carol');
    });
});
