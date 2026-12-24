import { matchAll } from './extraction/utils';

const IDENTIFIER_LABELS = [
    // English
    String.raw`\b(?:company|registration|reg|vat|tax|invoice|order|customer|reference|ref)\.?\s*(?:no\b|number\b|nr\b|#)`,
    // French
    String.raw`\b(?:n[°º]|no|numéro)\s*(?:de\s+)?(?:siret|siren|tva|commande|facture|client)`,
    String.raw`\b(?:siret|siren|tva\s+intracommunautaire)`,
    // German
    String.raw`\b(?:handelsregisternummer|hrb|hra|ust-?idnr|steuernummer|steuer-?nr|bestellnummer|rechnungsnummer|kundennummer)`,
    // Spanish
    String.raw`\b(?:cif|nif|(?:n[°º]|no|número)\s*de\s+(?:pedido|factura|cliente))`,
    // Italian
    String.raw`\b(?:p\.?\s*iva|partita\s+iva|codice\s+fiscale|(?:n\.?|numero)\s*(?:d'ordine|ordine|fattura|cliente))`,
    // Dutch
    String.raw`\b(?:kvk|btw)(?:-?nummer)?\b`,
    String.raw`\b(?:bestel|factuur|klant)-?nummer\b`,
];

// A value on the next line counts only after an explicit separator, so a label at the end of a
// heading or sentence does not swallow a code in the block that follows.
const IDENTIFIER_LABEL_RE = new RegExp(
    `(?:${IDENTIFIER_LABELS.join('|')})\\.?(?:[ \\t]*[:#][ \\t\\n]*|[ \\t]+)([A-Za-z0-9]+)`,
    'gi'
);

/**
 * Build the set of values written after an identifier label such as "Company no.:",
 * "N° SIRET" or "Kundennummer". Footers often carry these and they look like codes,
 * so candidates matching them are dropped.
 */
export function identifierBlacklist(text: string): Set<string> {
    return new Set(matchAll(IDENTIFIER_LABEL_RE, text));
}
