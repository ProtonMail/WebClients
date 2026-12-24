import type { ParsedArtifact } from './parseArtifacts';

/** File name stem that keeps the title as the user sees it, minus characters file systems reject. */
function buildArtifactFileStem(title: string): string {
    return (
        title
            .normalize('NFC')
            // Tabs/newlines become spaces before any remaining control characters are dropped.
            .replace(/\s+/g, ' ')
            .replace(/[\u0000-\u001f\u007f]+/g, '')
            .replace(/\s*[\\/:*?"<>|][\\/:*?"<>|\s]*/g, ' - ')
            .replace(/\s+/g, ' ')
            .slice(0, 120)
            // Leading/trailing dots and spaces are stripped or rejected by Windows and some sync clients.
            .replace(/^(?:\s-\s|[\s.])+|(?:\s-\s|[\s.])+$/g, '')
    );
}

export function buildArtifactFileName(artifact: ParsedArtifact, extension: string): string {
    const normalizedExtension = extension.replace(/^\./, '');
    return `${buildArtifactFileStem(artifact.title) || 'creation'}.${normalizedExtension}`;
}

export function escapeHtml(value: string): string {
    return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
