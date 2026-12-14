# Content search highlighting

How the views mark what a content search matched in a result. The views call `highlightMetadata` and `highlightString` (`ESAdapter`) with the message id and the field they render; this folder turns the result's highlights into what they display.

## Where the highlights come from

The search worker keeps each search's result set. For a result, it rebuilds the message's document from the message cache, the way it was indexed, and re-applies the query to it with foundation-search's `ResultSet.highlight` (`search/worker/SearchWorker.ts`, `search/worker/mailHighlights.ts`). That gives positions in the **indexed text**: the subject as indexed, the body stripped of its HTML, emails lowercased. The worker hands back, per result (`ResultHighlights`, `search/highlights.ts`):

- **runs**: indexed text cut at those positions, each piece marked or not: the whole subject, and a snippet of the body from a little before its first match;
- **terms**: per field, the distinct text the positions cover (`invoice`, `invioce`).

## Runs, or terms → runs

Runs are positions in the indexed text, so they can only be shown where that exact text is displayed. Everywhere else the displayed text differs, and the terms are found again in it, which gives runs for the displayed text (`termsToRuns.ts`).

| Displayed | Text displayed | Runs from |
| --- | --- | --- |
| List row subject | the subject | the worker, when it is the subject as indexed; terms otherwise (changed since indexed) |
| List row body line | the worker's snippet | the worker (the snippet _is_ indexed text) |
| Senders and recipients | a contact's name, or the name or address as the message spells it | terms |
| Open message subject | the conversation's or the decrypted subject | the worker when identical, terms otherwise |
| Open message body | the message's HTML | terms, found in its visible text |

The terms are what the engine matched in this message, so the query's fuzziness, wildcards and fields are already resolved: they are found literally. Case is ignored, as the engine ignores it when matching. Accents are not: a term is text from the message, accents included. The cost of finding terms again rather than using positions: every occurrence of a matched word is marked, not only the ones the engine reported, and a term is also found inside a longer word.

## Rendering runs

Runs are rendered as plain text (JSX, for `highlightMetadata`) or into an HTML string (for `highlightString`, the open message's body).

```
highlightMetadata(target, text) → highlightText(highlights, field, text)
    worker runs, or termRangesToRuns(text, findTermRanges(text, terms))
    → renderTextRuns(runs) → <span>…<mark>…</mark>…</span>

highlightString(target, html) → highlightHtml(highlights, html)
    → renderHtmlRuns(html, terms): findTermRanges on the parsed HTML's visible text,
      then <mark class="proton-search-highlight"> in its text nodes
```

`renderHtmlRuns` takes terms rather than runs: the visible text only exists once the HTML is parsed.

## Files

- `highlightResult.tsx`: `highlightText`, `highlightHtml`, picking runs or terms per field.
- `termsToRuns.ts`: `findTermRanges` (where the terms occur in a displayed text) and `termRangesToRuns`.
- `renderTextRuns.tsx`: `renderTextRuns`, and `runsText` to check runs are of the text displayed.
- `renderHtmlRuns.ts`: `renderHtmlRuns`.
