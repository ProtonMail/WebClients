import { create } from 'zustand';

import { getBusDriver } from '@proton/drive/modules/busDriver';

import type { PhotoItem } from './photos.types';
import { subscribeToPhotosEvents } from './subscribeToPhotosEvents';

export type { PhotoGroup, PhotoItem } from './photos.types';

interface PhotosStore {
    photoTimelineUids: Set<string>;
    photoItems: Map<string, PhotoItem>;

    isLoading: boolean;
    hasEverLoaded: boolean;

    eventSubscription: (() => void) | null;
    activeContexts: Set<string>;
    pendingSubscribePromise: Promise<void> | null;

    setPhotoItem: (photo: PhotoItem) => void;
    setPhotoItems: (photos: PhotoItem[]) => void;
    getPhotoItem: (uid: string) => PhotoItem | undefined;
    upsertPhotoAdditionalInfo: (photo: PhotoItem) => void;
    upsertPhotoAdditionalInfoBulk: (photos: PhotoItem[]) => void;
    removePhotoItems: (uids: readonly string[]) => void;

    setPhotoItemsWithoutTimeline: (photos: PhotoItem[]) => void;
    addRelatedPhotoNodeUid: (mainPhotoNodeUid: string, relatedPhotoNodeUid: string) => void;

    setLoading: (loading: boolean) => void;
    setHasEverLoaded: () => void;
    checkAndSetHasEverLoaded: () => void;

    subscribeToEvents: (context: string) => Promise<void>;
    unsubscribeFromEvents: (context: string) => Promise<void>;
}

export const usePhotosStore = create<PhotosStore>()((set, get) => {
    return {
        photoTimelineUids: new Set(),
        photoItems: new Map(),

        isLoading: false,
        hasEverLoaded: false,

        eventSubscription: null,
        activeContexts: new Set<string>(),
        pendingSubscribePromise: null,

        setPhotoItem: (photo: PhotoItem) => {
            set((state) => {
                const newPhotoTimelineUids = new Set(state.photoTimelineUids);
                newPhotoTimelineUids.add(photo.nodeUid);

                const newPhotoItems = new Map(state.photoItems);
                newPhotoItems.set(photo.nodeUid, photo);
                return {
                    photoItems: newPhotoItems,
                    photoTimelineUids: newPhotoTimelineUids,
                };
            });
        },

        setPhotoItems: (photos: PhotoItem[]) => {
            set((state) => {
                const newPhotoTimelineUids = new Set(state.photoTimelineUids);
                const newPhotoItems = new Map(state.photoItems);
                for (const photo of photos) {
                    newPhotoTimelineUids.add(photo.nodeUid);
                    const existing = newPhotoItems.get(photo.nodeUid);
                    newPhotoItems.set(photo.nodeUid, {
                        ...photo,
                        additionalInfo: photo.additionalInfo ?? existing?.additionalInfo,
                    });
                }
                return {
                    photoItems: newPhotoItems,
                    photoTimelineUids: newPhotoTimelineUids,
                };
            });
        },

        getPhotoItem: (uid: string) => get().photoItems.get(uid),

        upsertPhotoAdditionalInfo: (photo: PhotoItem) => {
            set((state) => {
                const newPhotoItems = new Map(state.photoItems);
                const existing = newPhotoItems.get(photo.nodeUid);
                newPhotoItems.set(
                    photo.nodeUid,
                    existing ? { ...photo, additionalInfo: photo.additionalInfo ?? existing.additionalInfo } : photo
                );
                return { photoItems: newPhotoItems };
            });
        },

        upsertPhotoAdditionalInfoBulk: (photos: PhotoItem[]) => {
            set((state) => {
                const newPhotoItems = new Map(state.photoItems);
                for (const photo of photos) {
                    const existing = newPhotoItems.get(photo.nodeUid);
                    newPhotoItems.set(
                        photo.nodeUid,
                        existing ? { ...photo, additionalInfo: photo.additionalInfo ?? existing.additionalInfo } : photo
                    );
                }
                return { photoItems: newPhotoItems };
            });
        },

        removePhotoItems: (uids) => {
            set((state) => {
                if (!uids.some((uid) => state.photoItems.has(uid) || state.photoTimelineUids.has(uid))) {
                    return state;
                }
                const photoItems = new Map(state.photoItems);
                const photoTimelineUids = new Set(state.photoTimelineUids);
                for (const uid of uids) {
                    photoItems.delete(uid);
                    photoTimelineUids.delete(uid);
                }
                return { photoItems, photoTimelineUids };
            });
        },

        setPhotoItemsWithoutTimeline: (photos: PhotoItem[]) => {
            set((state) => {
                const newPhotoItems = new Map(state.photoItems);
                for (const photo of photos) {
                    const existing = newPhotoItems.get(photo.nodeUid);
                    newPhotoItems.set(photo.nodeUid, {
                        ...photo,
                        additionalInfo: photo.additionalInfo ?? existing?.additionalInfo,
                    });
                }
                return { photoItems: newPhotoItems };
            });
        },

        addRelatedPhotoNodeUid: (mainPhotoNodeUid: string, relatedPhotoNodeUid: string) => {
            set((state) => {
                const existing = state.photoItems.get(mainPhotoNodeUid);
                if (!existing || existing.relatedPhotoNodeUids.includes(relatedPhotoNodeUid)) {
                    return state;
                }
                const newPhotoItems = new Map(state.photoItems);
                newPhotoItems.set(mainPhotoNodeUid, {
                    ...existing,
                    relatedPhotoNodeUids: [...existing.relatedPhotoNodeUids, relatedPhotoNodeUid],
                });
                return { photoItems: newPhotoItems };
            });
        },

        setLoading: (loading: boolean) => {
            set({ isLoading: loading });
            get().checkAndSetHasEverLoaded();
        },

        setHasEverLoaded: () => set({ hasEverLoaded: true }),

        checkAndSetHasEverLoaded: () => {
            const state = get();
            if (!state.isLoading && !state.hasEverLoaded) {
                state.setHasEverLoaded();
            }
        },

        subscribeToEvents: async (context: string) => {
            const { activeContexts, eventSubscription } = get();

            const newActiveContexts = new Set(activeContexts);
            newActiveContexts.add(context);
            set({ activeContexts: newActiveContexts });

            const pending = getBusDriver()
                .subscribePhotosEventsMyUpdates(context)
                .then(async () => {
                    if (eventSubscription) {
                        eventSubscription();
                    }
                    const unsubscribeFromEvents = await subscribeToPhotosEvents(get);
                    set({ eventSubscription: unsubscribeFromEvents, pendingSubscribePromise: null });
                });
            set({ pendingSubscribePromise: pending });
            await pending;
        },

        unsubscribeFromEvents: async (context: string) => {
            const { pendingSubscribePromise } = get();
            if (pendingSubscribePromise) {
                await pendingSubscribePromise;
            }

            await getBusDriver().unsubscribePhotosEventsMyUpdates(context);

            const { activeContexts, eventSubscription } = get();
            const newActiveContexts = new Set(activeContexts);
            newActiveContexts.delete(context);
            set({ activeContexts: newActiveContexts });

            if (newActiveContexts.size === 0 && eventSubscription) {
                eventSubscription();
                set({ eventSubscription: null });
            }
        },
    };
});
