/**
 * Path of a node in the Drive app, relative to the app: `/n/<nodeUid>`.
 *
 * Use it for every link to a node so callers only pass the node UID, and the URL format can change (or take options)
 * in one place. Inside Drive, navigate to it; from another app, open it with `useAppLink` or `AppLink`, which add the
 * Drive domain and the current session.
 */
export const getDriveNodePath = (nodeUid: string) => `/n/${nodeUid}`;
