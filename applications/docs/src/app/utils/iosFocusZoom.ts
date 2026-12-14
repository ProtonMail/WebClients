import { isIos } from '@proton/shared/lib/helpers/browser'

/**
 * Stops iOS Safari zooming the page in when a field with text smaller than 16px gets focus (a cell being edited in
 * Sheets, inside the editor's iframe: iOS zooms this page, the top one, whose viewport it reads).
 *
 * `maximum-scale=1` does that on iOS without taking pinch-zoom away, as iOS ignores it for pinching. Only on iOS:
 * elsewhere (Android's Chrome) it would stop people zooming in.
 */
export function preventIosFocusZoom(doc: Document = document, isIosDevice: () => boolean = isIos): void {
  if (!isIosDevice()) {
    return
  }
  const viewport = doc.querySelector<HTMLMetaElement>('meta[name="viewport"]')
  if (!viewport || /maximum-scale/.test(viewport.content)) {
    return
  }
  viewport.content = `${viewport.content}, maximum-scale=1`
}
