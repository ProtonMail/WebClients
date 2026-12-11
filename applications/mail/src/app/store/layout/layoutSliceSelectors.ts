import { createSelector } from '@reduxjs/toolkit';

import type { MailState } from '../store';

const layout = (state: MailState) => state.layout;

export const selectLayoutIsExpanded = createSelector([layout], (layout) => layout.sidebarExpanded);
export const selectSelectAll = createSelector([layout], (layout) => layout.selectAll);
export const selectDraggingElements = createSelector([layout], (layout) => layout.draggingElements);
export const selectAliasSpotlightDue = createSelector([layout], (layout) => layout.aliasSpotlightDue);
export const selectAliasesOpenedFromSpotlight = createSelector([layout], (layout) => layout.aliasesOpenedFromSpotlight);
export const selectBottomRightSpotlightShown = createSelector([layout], (layout) => layout.bottomRightSpotlightShown);
