import { createContext, useContext } from 'react';

/**
 * The picture-in-picture window's document, undefined outside the window. Passed as `ownerDocument` to the shared
 * popovers, tooltips, modals and focus traps the window renders, so they open and listen there.
 */
export const PictureInPictureDocumentContext = createContext<Document | undefined>(undefined);

export const usePictureInPictureDocument = () => useContext(PictureInPictureDocumentContext);
