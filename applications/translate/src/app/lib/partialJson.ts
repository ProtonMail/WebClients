/**
 * The finished objects of a list in JSON that is still arriving, such as `{"blocks": [{…}, {…}, {"tra`. The list has to
 * be a direct property of the answer. Anything unfinished or broken is left out.
 */
export const getFinishedItems = <T>(json: string, property: string): T[] => {
    const start = new RegExp(`"${property}"\\s*:\\s*\\[`).exec(json);
    if (!start) {
        return [];
    }
    const items: T[] = [];
    let depth = 0;
    let itemStart = 0;
    let isInText = false;
    for (let i = start.index + start[0].length; i < json.length; i++) {
        const char = json[i];
        if (isInText) {
            if (char === '\\') {
                i++;
            } else if (char === '"') {
                isInText = false;
            }
        } else if (char === '"') {
            isInText = true;
        } else if (char === '{' || char === '[') {
            if (depth === 0) {
                itemStart = i;
            }
            depth++;
        } else if (char === '}' || char === ']') {
            if (depth === 0) {
                break;
            }
            depth--;
            if (depth === 0) {
                try {
                    items.push(JSON.parse(json.slice(itemStart, i + 1)));
                } catch {
                    return items;
                }
            }
        }
    }
    return items;
};

/**
 * Of a list of texts by id that is still arriving, the one being written: its id, and how many characters of its
 * `translation` are there so far. Nothing when the id isn't there yet.
 */
export const getWrittenText = (json: string, property: string): { id: string; written: number } | undefined => {
    const start = new RegExp(`"${property}"\\s*:\\s*\\[`).exec(json);
    if (!start) {
        return undefined;
    }
    let depth = 0;
    let itemStart = -1;
    let isInText = false;
    for (let i = start.index + start[0].length; i < json.length; i++) {
        const char = json[i];
        if (isInText) {
            if (char === '\\') {
                i++;
            } else if (char === '"') {
                isInText = false;
            }
        } else if (char === '"') {
            isInText = true;
        } else if (char === '{') {
            if (depth === 0) {
                itemStart = i;
            }
            depth++;
        } else if (char === '}') {
            depth--;
            if (depth === 0) {
                itemStart = -1;
            }
        } else if (char === ']' && depth === 0) {
            return undefined;
        }
    }
    if (itemStart < 0) {
        return undefined;
    }
    const open = json.slice(itemStart);
    const id = /"id"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(open);
    const translation = /"translation"\s*:\s*"((?:[^"\\]|\\.)*)/.exec(open);
    return id ? { id: id[1], written: translation ? translation[1].replace(/\\./g, '.').length : 0 } : undefined;
};
