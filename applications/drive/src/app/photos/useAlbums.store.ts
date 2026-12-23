import { create } from 'zustand';

import { SdkClient, getBusDriver } from '@proton/drive/modules/busDriver';
import type { Member, MemberRole } from '@proton/drive/sdk';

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
    isLoadingList: boolean;
    hasEverLoadedList: boolean;

    currentAlbumNodeUid: string | undefined;
    getCurrentAlbum: () => AlbumItem | undefined;
    isLoading: boolean;
    hasEverLoaded: boolean;

    setAlbums: (albums: AlbumItem[]) => void;
    upsertAlbums: (albums: AlbumItem[]) => void;
    upsertAlbum: (album: AlbumItem) => void;
    removeNodes: (uids: readonly string[]) => void;
    cleanupStaleAlbums: (fetchedUids: Set<string>, isOwner?: boolean) => void;
    setLoadingList: (loading: boolean) => void;

    setCurrentAlbumNodeUid: (nodeUid: string) => void;
    setCoverNodeUid: (coverNodeUid: string) => void;
    clearCurrentAlbum: () => void;

    setPhotoNodeUids: (uids: string[]) => void;
    addPhotoNodeUids: (albumUid: string, uids: string[]) => void;
    addPhotoNodeUid: (albumUid: string, uid: string) => void;
    removePhotoNodeUids: (albumUid: string, uids: string[]) => void;

    setLoading: (loading: boolean) => void;
    setHasEverLoaded: () => void;
    checkAndSetHasEverLoaded: () => void;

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
    isLoadingList: false,
    hasEverLoadedList: false,

    currentAlbumNodeUid: undefined,
    getCurrentAlbum: () => {
        const state = get();
        return state.currentAlbumNodeUid ? state.albums.get(state.currentAlbumNodeUid) : undefined;
    },
    isLoading: false,
    hasEverLoaded: false,

    setAlbums: (albums) => {
        const map = new Map(albums.map((a) => [a.nodeUid, a]));
        const albumsUids = sortAlbumUidsByLastActivity(
            albums.map((a) => a.nodeUid),
            map
        );
        set({ albums: map, albumsUids, isLoadingList: false, hasEverLoadedList: true });
    },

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

    cleanupStaleAlbums: (fetchedUids, isOwner) => {
        set((state) => {
            const albums = new Map(state.albums);
            for (const [uid, album] of albums) {
                if (fetchedUids.has(uid)) {
                    continue;
                }
                if (isOwner === undefined || album.isOwner === isOwner) {
                    albums.delete(uid);
                }
            }
            return { albums, albumsUids: state.albumsUids.filter((uid) => albums.has(uid)) };
        });
    },

    setLoadingList: (loading) => {
        set({ isLoadingList: loading });
    },

    setCurrentAlbumNodeUid: (nodeUid) => {
        set((state) => {
            if (state.currentAlbumNodeUid === nodeUid) {
                return state;
            }
            return { currentAlbumNodeUid: nodeUid, isLoading: false, hasEverLoaded: false };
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
        set({ currentAlbumNodeUid: undefined, isLoading: false, hasEverLoaded: false });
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

    subscribeToAlbumEvents: async (treeEventScopeId: string, context: string) => {
        getBusDriver().subscribePhotosEventsScope(treeEventScopeId, context);
        return () => getBusDriver().unsubscribeSdkEventsScope(treeEventScopeId, context, SdkClient.Photos);
    },
}));
