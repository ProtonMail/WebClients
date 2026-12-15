const LABEL_REGEX = /^[a-z0-9][a-z0-9-]{0,62}$/;

/**
 * Mirrors the label rule the server applies, so the common typo is caught without a round trip: a hostname label of
 * lowercase letters, digits and hyphens, at most 63 characters, not ending in a hyphen, and without `--` in
 * positions 3 and 4, which is reserved for IDNA (an `xn--` punycode label would display as Unicode).
 *
 * Expects a trimmed, lowercased label: the server lowercases names itself, so callers normalize first rather than
 * refuse capital letters. Whether a well-formed name is reserved or taken is left to the server.
 */
export const isValidProtonSubdomainLabel = (label: string) =>
    LABEL_REGEX.test(label) && !label.endsWith('-') && label.slice(2, 4) !== '--';
