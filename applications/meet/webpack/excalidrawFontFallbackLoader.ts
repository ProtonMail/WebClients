// Excalidraw retries a font that fails to load from EXCALIDRAW_ASSET_PATH from esm.sh, which would expose
// the user's IP address to a third party. The retry goes to the page's own origin instead.
module.exports = function excalidrawFontFallbackLoader(source: string) {
    return source.replaceAll('`https://esm.sh/', '`${window.location.origin}/');
};
