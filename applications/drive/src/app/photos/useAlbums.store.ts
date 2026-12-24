import { create } from 'zustand';

import { SdkClient, getBusDriver } from '@proton/drive/modules/busDriver';
import type { Member, MemberRole } from '@proton/drive/sdk';

import { endLoadingState, startLoadingState } from '../utils/loadingState';

export interface AlbumItem {
    nodeUid: string;
    coverNodeUid: string | undefined;
    photoCount: number | undefined;
    lastActivityTime: Date;
    name: string;
    createTime: Date;
    isShared: boolean;
    directRole: MemberRole;
    isOwner: boolean;
    members?: Member[];
    photoNodeUids?: Set<string>;
    hasSignatureIssues: boolean;
    ownedBy: string | undefined;
    parentNodeUid: string | undefined;
    treeEventScopeId: string;
    /** @deprecated Only used internally for legacy URL routing. */
    deprecatedShareId: string | undefined;
}

interface AlbumsStore {
    albums: Map<string, AlbumItem>;
    albumsUids: string[];
    // List loads in progress: a reload can start while another load still runs.
    pendingListLoads: number;
    isLoadingList: boolean;
    hasEverLoadedList: boolean;

    currentAlbumNodeUid: string | undefined;
    getCurrentAlbum: () => AlbumItem | undefined;
    // Album loads in progress, whatever the album: the loading state ends with the last one.
    pendingLoads: number;
    isLoading: boolean;
    hasEverLoaded: boolean;

    upsertAlbums: (albums: AlbumItem[]) => void;
    upsertAlbum: (album: AlbumItem) => void;
    removeNodes: (uids: readonly string[]) => void;
    startLoadingList: () => void;
    endLoadingList: () => void;

    setCurrentAlbumNodeUid: (nodeUid: string) => void;
    setCoverNodeUid: (coverNodeUid: string) => void;
    clearCurrentAlbum: () => void;

    setPhotoNodeUids: (uids: string[]) => void;
    addPhotoNodeUids: (albumUid: string, uids: string[]) => void;
    addPhotoNodeUid: (albumUid: string, uid: string) => void;
    removePhotoNodeUids: (albumUid: string, uids: string[]) => void;

    startLoading: () => void;
    endLoading: () => void;

    subscribeToAlbumEvents: (treeEventScopeId: string, context: string) => Promise<() => Promise<void>>;
}

const sortAlbumUidsByLastActivity = (uids: string[], albums: Map<string, AlbumItem>): string[] =>
    [...uids].sort((a, b) => {
        const timeA = albums.get(a)?.lastActivityTime.getTime() ?? 0;
        const timeB = albums.get(b)?.lastActivityTime.getTime() ?? 0;
        return timeB - timeA;
    });

export const useAlbumsStore = create<AlbumsStore>()((set, get) => ({
    albums: new Map(),
    albumsUids: [],
    pendingListLoads: 0,
    isLoadingList: false,
    hasEverLoadedList: false,

    currentAlbumNodeUid: undefined,
    getCurrentAlbum: () => {
        const state = get();
        return state.currentAlbumNodeUid ? state.albums.get(state.currentAlbumNodeUid) : undefined;
    },
    pendingLoads: 0,
    isLoading: false,
    hasEverLoaded: false,

    upsertAlbums: (albums) => {
        set((state) => {
            const newAlbums = new Map(state.albums);
            const newUids = [...state.albumsUids];
            for (const album of albums) {
                if (!newAlbums.has(album.nodeUid)) {
                    newUids.push(album.nodeUid);
                }
                const existing = newAlbums.get(album.nodeUid);
                newAlbums.set(album.nodeUid, {
                    photoNodeUids: existing?.photoNodeUids,
                    members: existing?.members,
                    ...album,
                });
            }
            return { albums: newAlbums, albumsUids: sortAlbumUidsByLastActivity(newUids, newAlbums) };
        });
    },

    upsertAlbum: (album) => {
        get().upsertAlbums([album]);
    },

    removeNodes: (uids) => {
        set((state) => {
            // One commit for the whole event: each one re-renders the album list.
            const removed = new Set(uids);
            let albums: Map<string, AlbumItem> | undefined;
            for (const [albumUid, album] of state.albums) {
                if (removed.has(albumUid)) {
                    albums ??= new Map(state.albums);
                    albums.delete(albumUid);
                    continue;
                }
                const photos = album.photoNodeUids;
                if (!photos || !uids.some((uid) => photos.has(uid))) {
                    continue;
                }
                const photoNodeUids = new Set(photos);
                for (const uid of removed) {
                    photoNodeUids.delete(uid);
                }
                albums ??= new Map(state.albums);
                albums.set(albumUid, { ...album, photoNodeUids });
            }
            if (!albums) {
                return state;
            }
            const albumsUids =
                albums.size === state.albums.size
                    ? state.albumsUids
                    : state.albumsUids.filter((uid) => !removed.has(uid));
            return { albums, albumsUids };
        });
    },

    startLoadingList: () =>
        set((state) => {
            const { pendingLoads, isLoading } = startLoadingState({ pendingLoads: state.pendingListLoads });
            return { pendingListLoads: pendingLoads, isLoadingList: isLoading };
        }),

    endLoadingList: () =>
        set((state) => {
            const { pendingLoads, isLoading, hasEverLoaded } = endLoadingState({
                pendingLoads: state.pendingListLoads,
                hasEverLoaded: state.hasEverLoadedList,
            });
            return { pendingListLoads: pendingLoads, isLoadingList: isLoading, hasEverLoadedList: hasEverLoaded };
        }),

    setCurrentAlbumNodeUid: (nodeUid) => {
        set((state) => {
            if (state.currentAlbumNodeUid === nodeUid) {
                return state;
            }
            // The loading state follows the loads in progress (pendingLoads), not the album.
            return { currentAlbumNodeUid: nodeUid, hasEverLoaded: false };
        });
    },

    setCoverNodeUid: (coverNodeUid: string) => {
        set((state) => {
            if (!state.currentAlbumNodeUid) {
                return state;
            }
            const albums = new Map(state.albums);
            const existing = albums.get(state.currentAlbumNodeUid);
            if (existing) {
                albums.set(state.currentAlbumNodeUid, { ...existing, coverNodeUid });
            }
            return { albums };
        });
    },

    clearCurrentAlbum: () => {
        set({ currentAlbumNodeUid: undefined, hasEverLoaded: false });
    },

    setPhotoNodeUids: (uids: string[]) => {
        set((state) => {
            if (!state.currentAlbumNodeUid) {
                return state;
            }
            const albums = new Map(state.albums);
            const existing = albums.get(state.currentAlbumNodeUid);
            if (!existing) {
                return state;
            }
            const existingUids = existing.photoNodeUids;
            const isSameSet =
                existingUids !== undefined &&
                existingUids.size === uids.length &&
                uids.every((uid) => existingUids.has(uid));
            if (isSameSet) {
                return state;
            }
            albums.set(state.currentAlbumNodeUid, {
                ...existing,
                photoNodeUids: new Set(uids),
            });
            return { albums };
        });
    },

    addPhotoNodeUids: (albumUid: string, uids: string[]) => {
        set((state) => {
            if (!albumUid) {
                return state;
            }
            const albums = new Map(state.albums);
            const existing = albums.get(albumUid);
            if (!existing) {
                return state;
            }
            const newPhotoNodeUids = new Set(existing.photoNodeUids);
            const newUids = uids.filter((uid) => !newPhotoNodeUids.has(uid));
            for (const uid of newUids) {
                newPhotoNodeUids.add(uid);
            }
            albums.set(albumUid, {
                ...existing,
                photoNodeUids: newPhotoNodeUids,
            });
            return { albums };
        });
    },

    addPhotoNodeUid: (albumUid: string, uid: string) => {
        get().addPhotoNodeUids(albumUid, [uid]);
    },

    removePhotoNodeUids: (albumUid: string, uids: string[]) => {
        set((state) => {
            const albums = new Map(state.albums);
            const existing = albums.get(albumUid);
            if (!existing) {
                return state;
            }
            const newPhotoNodeUids = new Set(existing.photoNodeUids);
            for (const uid of uids) {
                newPhotoNodeUids.delete(uid);
            }
            albums.set(albumUid, {
                ...existing,
                photoNodeUids: newPhotoNodeUids,
            });
            return { albums };
        });
    },

    startLoading: () => set(startLoadingState),

    endLoading: () => set(endLoadingState),

    subscribeToAlbumEvents: async (treeEventScopeId: string, context: string) => {
        getBusDriver().subscribePhotosEventsScope(treeEventScopeId, context);
        return () => getBusDriver().unsubscribeSdkEventsScope(treeEventScopeId, context, SdkClient.Photos);
    },
}));
