// The sentence of a refusal or a fault on the publish pages (05 M16 and M20 States). errors.ts words every code; a
// campus closed since the list was read is `not_found` on `campus_id` (03 DL-18), which would read "This trip isn't
// available", so it has its own sentence here (B28 fixes).
import { tk } from '@cousj/i18n';
import { errorText, type AppError, type ErrorText } from '../../lib/errors';

const CAMPUS_CLOSED = tk('publish.review.campusClosed');

export function isCampusClosed(error: AppError): boolean {
  return error.code === 'not_found' && error.params?.['field'] === 'campus_id';
}

const CAR_GONE = tk('publish.review.carGone');

export function isCarRefused(error: AppError): boolean {
  return error.code === 'invalid_input' && error.params?.['field'] === 'vehicle_id';
}

export function publishErrorText(
  error: AppError,
  ref: string,
): ErrorText | { key: typeof CAMPUS_CLOSED | typeof CAR_GONE; params: Record<string, never> } {
  if (isCarRefused(error)) return { key: CAR_GONE, params: {} };
  return isCampusClosed(error) ? { key: CAMPUS_CLOSED, params: {} } : errorText(error, ref);
}
