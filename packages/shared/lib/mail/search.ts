export interface Filter {
    [key: string]: number;
}

export interface Sort {
    sort: 'Time' | 'Size' | 'SnoozeTime';
    desc: boolean;
}

export interface SearchParameters {
    address?: string;
    from?: string;
    to?: string;
    keyword?: string;
    begin?: number;
    end?: number;
    wildcard?: number;
    /**
     * 1 to only find messages with attachments. Unlike the list's `Attachments` filter, it is part of the
     * search, so a search made only of it is still a search.
     */
    attachments?: number;
    /**
     * 1 to only find unread messages. The list applies it as its Unread filter, but unlike `filter=unread` it is
     * part of the search, so a search made only of it is still a search.
     */
    unread?: number;
    /** 1 to only find starred messages, in whatever folder the search runs in. */
    starred?: number;
    /** The ID of a label every result must have, on top of the folder the search runs in. */
    label?: string;
    /**
     * The ID of the category every result must be in, whatever folder the search runs in. It replaces the category
     * of the inbox tab the search may run from.
     */
    category?: string;
}
