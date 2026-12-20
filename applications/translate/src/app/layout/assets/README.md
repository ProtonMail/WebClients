# Layout assets

| File | What | Source | License |
| --- | --- | --- | --- |
| `text-detector.onnx` | Finds where lines of text are in an image. It reads nothing. | PP-OCRv6 detection, small, by PaddleOCR (Baidu), as converted by [RapidOCR](https://github.com/RapidAI/RapidOCR) 3.10.1 | Apache-2.0 (`text-detector-LICENSE.txt`) |
| `fonts/Liberation*.ttf` | Text set into translated PDFs: Latin, Greek and Cyrillic, as wide as Arial, Times and Courier | [Liberation Fonts](https://github.com/liberationfonts/liberation-fonts) 2.1.5 | SIL OFL 1.1 (`fonts/LICENSE`) |
| `hyphenation-licenses.txt` | Notices of the patterns that divide words, which are in the package `hyphenopoly` | [TeX hyphenation patterns](https://github.com/hyphenation/tex-hyphen), and Hyphenopoly's own for German | MIT, BSD and similar |

The model and the fonts are downloaded the first time an image or a PDF is translated.
