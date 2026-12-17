import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { API_URL } from '../api.config';

const TOKEN_KEY = 'volley-token';

/** The log-in token for this browser tab, if logged in. */
export function readToken(): string | null {
  return sessionStorage.getItem(TOKEN_KEY);
}

export function writeToken(token: string | null): void {
  if (token) sessionStorage.setItem(TOKEN_KEY, token);
  else sessionStorage.removeItem(TOKEN_KEY);
}

/** Adds "Authorization: Bearer <token>" to requests to the API while logged in. */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const token = readToken();
  return token && req.url.startsWith(API_URL)
    ? next(req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }))
    : next(req);
};

/**
 * An Error whose message can be shown to the person: the API's message (the "title" of its
 * error response) or a plain fallback. status is the HTTP status, 0 when the API was not reached.
 */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export function toApiError(e: unknown, fallback = 'Something went wrong. Try again.'): ApiError {
  if (e instanceof ApiError) return e;
  if (e instanceof HttpErrorResponse) {
    if (e.status === 0) return new ApiError('No connection to the server. Check the internet.', 0);
    const title = (e.error as { title?: unknown } | null)?.title;
    if (e.status === 401) return new ApiError('Log in again.', 401);
    if (e.status === 403 && typeof title !== 'string') {
      return new ApiError('Only the organiser can do that.', 403);
    }
    return new ApiError(typeof title === 'string' ? title : fallback, e.status);
  }
  return new ApiError(e instanceof Error && e.message ? e.message : fallback, -1);
}
