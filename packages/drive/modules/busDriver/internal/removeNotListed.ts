type RemoveNotListedOptions = {
    // What the view showed before the listing started.
    before: Iterable<string>;
    // What the listing returned. Call only once the listing succeeded.
    listed: ReadonlySet<string>;
    // Called once with what is not listed anymore, if anything.
    remove: (uids: string[]) => void;
    // Whether an item not listed anymore is still to remove, e.g. it was not moved meanwhile.
    shouldRemove?: (uid: string) => boolean;
};

/**
 * Reconciles a view after a successful reload: removes what it showed before
 * and is not listed anymore. Items added meanwhile, e.g. by events, are kept.
 * A failed listing must not call it, so that the view keeps what it shows.
 */
export const removeNotListed = ({ before, listed, remove, shouldRemove }: RemoveNotListedOptions) => {
    const notListed = [...before].filter((uid) => !listed.has(uid) && (shouldRemove?.(uid) ?? true));
    if (notListed.length) {
        remove(notListed);
    }
};

type ReloadAndRemoveNotListedOptions = {
    // What the view shows. Read before the listing starts.
    shown: () => Iterable<string>;
    // Lists the items and returns their UIDs. Throws if the listing fails.
    load: () => Promise<ReadonlySet<string>>;
    // Called once with what is not listed anymore, if anything.
    remove: (uids: string[]) => void;
};

/**
 * Reloads a view and removes what it showed before the listing started and is
 * not listed anymore. Items added meanwhile are kept, and so is everything if
 * the listing fails (it throws).
 */
export const reloadAndRemoveNotListed = async ({ shown, load, remove }: ReloadAndRemoveNotListedOptions) => {
    const before = shown();
    const listed = await load();
    removeNotListed({ before, listed, remove });
};
