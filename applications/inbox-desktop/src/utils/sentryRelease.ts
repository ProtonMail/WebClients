import pkg from "../../package.json";

// The app and forge.config.ts share these values because Sentry applies a source map only when the release and
// dist of the event equal those of the upload.

// Returns a formatted string with correct package name, version and packaged status.
// @param {boolean} isPackaged
export const getSentryRelease = (isPackaged: boolean): string => {
    return `${pkg.name}@${pkg.version}+${isPackaged ? "packaged" : "unpackaged"}`;
};

// Each platform, the snap and every IDA rebuild ship a different bundle under the same version.
export const getSentryDist = (): string | undefined => {
    const idaTag = process.env.IDA_TAG;
    if (!idaTag || idaTag === "NOIDA") {
        return undefined;
    }

    return `${idaTag}-${process.platform}${process.env.IS_SNAP === "1" ? "-snap" : ""}`;
};
