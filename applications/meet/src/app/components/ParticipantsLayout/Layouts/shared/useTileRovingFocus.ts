import { useToolbarRovingFocus } from '@proton/hooks/useToolbarRovingFocus';

const TILE_ITEM_SELECTOR = [
    '.participant-tile-body',
    '.participant-tile-body button:not([disabled])',
    '.screen-share-tile',
    '.screen-share-tile button:not([disabled])',
].join(', ');

export const useTileRovingFocus = () =>
    useToolbarRovingFocus({ orientation: 'both', itemSelector: TILE_ITEM_SELECTOR }).toolbarProps;
