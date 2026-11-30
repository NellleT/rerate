export class HttpError extends Error {
  constructor(status, url) {
    super(`HTTP ${status}${url ? ` for ${url}` : ''}`);
    this.name = 'HttpError';
    this.status = status;
  }
}

/** Rate limits, server hiccups and dropped connections are worth another try. */
export function isTransient(error) {
  if (error instanceof HttpError) return error.status === 429 || error.status >= 500;
  return error?.name === 'TypeError'; // fetch() network failure
}
