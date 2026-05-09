export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public details?: unknown,
    /** Machine-readable client code (e.g. INSUFFICIENT_LIVES). */
    public code?: string
  ) {
    super(message);
    this.name = 'HttpError';
  }
}
