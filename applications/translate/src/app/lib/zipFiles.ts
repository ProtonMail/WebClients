import { getSafeFileName } from './fileName';

interface ZipEntry {
    name: string;
    content: Blob;
}

/**
 * Names that are all different, as an archive needs them: a name used before gets a number before its extension, as a
 * browser numbers a download of a name it has, so `notes.fr.txt` comes again as `notes.fr (2).txt`. Names that differ
 * only in capitals are the same name on some systems, and are numbered too.
 */
export const getUniqueNames = (names: string[]) => {
    const used = new Set<string>();
    return names.map((name) => {
        const dot = name.lastIndexOf('.');
        const [base, extension] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
        let unique = name;
        for (let count = 2; used.has(unique.toLowerCase()); count++) {
            unique = `${base} (${count})${extension}`;
        }
        used.add(unique.toLowerCase());
        return unique;
    });
};

/**
 * One ZIP with the files, in their order. They are stored as they are, not compressed again: PDFs and Office files are
 * compressed already, and text files are small. Packing is then quick, without a worker. Names can come from anyone
 * (a shared Drive file), so each is made one plain name first: an extractor can't be led outside its folder.
 */
export const zipFiles = async (entries: ZipEntry[]) => {
    // Loaded when a ZIP is asked for: most visits never need one.
    const { zipSync } = await import(/* webpackChunkName: "zip" */ 'fflate');
    const names = getUniqueNames(entries.map(({ name }) => getSafeFileName(name)));
    const contents = await Promise.all(entries.map(async ({ content }) => new Uint8Array(await content.arrayBuffer())));
    const files: Record<string, Uint8Array<ArrayBuffer>> = {};
    names.forEach((name, index) => {
        files[name] = contents[index];
    });
    const archive = zipSync(files, { level: 0 });
    return new Blob([archive], { type: 'application/zip' });
};
