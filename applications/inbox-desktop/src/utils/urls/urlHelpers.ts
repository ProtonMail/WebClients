export const addHashToCurrentURL = (currentURLString: string, hash: string) => {
    try {
        const currentURL = new URL(currentURLString);
        if (currentURL.hash) {
            currentURL.hash.replace("#", "");
        }
        currentURL.hash = hash;
        return currentURL.toString();
    } catch (error) {
        console.error("Error while parsing addHashToCurrentURL url");
    }
    return currentURLString;
};

export const urlHasMailto = (url: string): boolean => {
    return url.includes("#mailto=");
};

export const urlHasOpenMailParams = (url: string): boolean => {
    return url.includes("#labelID=") || url.includes("#elementID=");
};

export const parseURLParams = (url: string): URLSearchParams | undefined => {
    const question = url.indexOf("?");
    if (question === -1 || question === url.length - 1) return undefined;

    return new URLSearchParams(url.substring(question + 1));
};

export const removeQueryParam = (search: string, name: string) =>
    search
        .replace(/^\?/, "")
        .split("&")
        .filter((pair) => pair !== "" && pair.split("=")[0] !== name)
        .join("&");

export const CALENDAR_GEN_PARAM = "gen";
export const CALENDAR_OLD_GEN = "old";
