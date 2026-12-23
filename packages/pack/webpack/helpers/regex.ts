/**
 * Escape a string for a regex. NOTE: Does not cover all cases. Just the ones we expect.
 */
const escapeRegex = (str: string) => str.replace(/[-.]/g, '\\$&');

/**
 * Transform an array of strings into a regex catch.
 */
const transform = (arr: string[] = []) => {
    return arr.map(escapeRegex).join('|');
};

/**
 * Exclude all node modules, EXCEPT the node modules specified.
 * pnpm stores packages at node_modules/.pnpm/<id>/node_modules/<name>, so the .pnpm segment is
 * skipped and the inner node_modules segment decides.
 */
export const excludeNodeModulesExcept = (nodeModules: string[] = []) =>
    `/node_modules/(?!(\\.pnpm/|${transform(nodeModules)}))`;

export const excludeFiles = (arr: string[] = []) => `${transform(arr)}`;

export const createRegex = (...regexes: string[]) => new RegExp(`${regexes.join('|')}`);
