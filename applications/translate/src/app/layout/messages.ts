import type { LayoutErrorReason } from './errors';
import type { Quad } from './image/quads';
import type { ImagePart, ImageStage } from './image/translateImage';
import type { Rect } from './pdf/geometry';
import type { PdfPart } from './pdf/translatePdf';
import type { LayoutRequests, LineInfo, TextContext, TextKind } from './requests';

type RequestName = keyof LayoutRequests;
/** What the worker sends of each request. The page adds the callback for parts of the answer. */
interface RequestParameters {
    readSheet: Parameters<LayoutRequests['readSheet']>;
    translateLines: [image: string, lines: LineInfo[]];
    translateTexts: [texts: Record<string, string>, kind: TextKind, context: TextContext | undefined];
    findTerms: Parameters<LayoutRequests['findTerms']>;
    shortenTexts: Parameters<LayoutRequests['shortenTexts']>;
}
export type RequestCall = { [N in RequestName]: { name: N; parameters: RequestParameters[N] } }[RequestName];
export type PdfVersion = 'original' | 'translated';

export type ToWorker =
    | { type: 'image'; image: ImageBitmap; target: string; format: 'image/jpeg' | 'image/png' }
    | { type: 'pdf'; data: Uint8Array<ArrayBuffer>; target: string; maxPages: number }
    | { type: 'render'; id: number; page: number; version: PdfVersion; width: number }
    | { type: 'edit'; changes: Record<string, string> }
    | { type: 'editImage'; changes: Record<string, string> }
    | { type: 'part'; id: number; value: unknown; extra?: unknown }
    | { type: 'answer'; id: number; value: unknown }
    | { type: 'refusal'; id: number; error: string }
    | { type: 'ping' };

export type FromWorker =
    | ({ type: 'request'; id: number } & RequestCall)
    | { type: 'lines'; quads: Quad[]; width: number; height: number }
    /** Counts lines for images, and characters for PDFs. */
    | { type: 'progress'; stage: ImageStage; done: number; total: number }
    | { type: 'preview'; picture: ImageBitmap; openLines: Quad[] }
    | {
          type: 'image';
          blob: Blob;
          language: string;
          texts: string[];
          hasChanged: boolean;
          parts?: ImagePart[];
      }
    | { type: 'pages'; pages: [number, number][] }
    | { type: 'page'; page: number; picture: ImageBitmap; isFinished: boolean }
    /**
     * Where on a page the paragraph is that is being translated, in the units of the page's size, and how much of its
     * translation is written, from 0 to 1.
     */
    | { type: 'paragraph'; page: number; place?: Rect; share?: number }
    | {
          type: 'pdf';
          blob: Blob;
          language: string;
          texts: string[][];
          hasChanged: boolean;
          asPictures: boolean;
          parts?: PdfPart[];
      }
    | { type: 'rendered'; id: number; picture?: ImageBitmap }
    | { type: 'failed'; reason?: LayoutErrorReason }
    | { type: 'pong' };
