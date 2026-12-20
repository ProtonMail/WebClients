import { init } from '@embedpdf/pdfium';

type Call = (...a: number[]) => number;
/** What the module has beyond its types: every function of PDFium, with an underscore. */
interface Build {
    [name: `_${string}`]: Call;
    HEAPU8: Uint8Array<ArrayBuffer>;
    HEAPF32: Float32Array;
    HEAPF64: Float64Array;
    HEAP32: Int32Array;
    wasmExports: Record<string, Call>;
}
export interface Pdfium {
    f: Record<string, Call>; // FPDF_..., FPDFText_..., FPDFPageObj_...
    out: number; // scratch space: up to 8 numbers
    bytes(): Uint8Array<ArrayBuffer>;
    float(i: number): number;
    double(i: number): number;
    int(i: number): number;
}

export async function loadPdfium(wasm: ArrayBuffer): Promise<Pdfium> {
    const p = await init({ wasmBinary: wasm });
    p.PDFiumExt_Init();
    const m = p.pdfium as typeof p.pdfium & Build;
    const out = m.wasmExports.malloc!(64);
    const calls: Record<string, Call> = {};
    const f = new Proxy(calls, {
        get(made, name: string) {
            const call = m[`_${name}`] ?? m.wasmExports[name];
            if (!call) {
                throw Error(`PDFium has no ${name}`);
            }
            return (made[name] = call);
        },
    });
    // the heap moves when it grows, so the views are looked up each time
    return {
        f,
        out,
        bytes: () => m.HEAPU8,
        float: (i) => m.HEAPF32[(out >> 2) + i]!,
        double: (i) => m.HEAPF64[(out >> 3) + i]!,
        int: (i) => m.HEAP32[(out >> 2) + i]!,
    };
}
