import { format } from 'date-fns'

/**
 * Return a date string as a unique appendage for a file name that doesn't cause issues for native clients.
 * (Avoiding characters such as /)
 */
export function getPlatformFriendlyDateForFileName(): string {
  // Numeric and locale-independent: isDefaultDocumentName matches this exact shape.
  // eslint-disable-next-line custom-rules/date-formatting-locale
  return format(new Date(), 'yyyy-MM-dd HH.mm.ss')
}
