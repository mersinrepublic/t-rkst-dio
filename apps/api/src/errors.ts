export type ErrorCode =
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'INSUFFICIENT_SCOPE'
  | 'NOT_FOUND'
  | 'VALIDATION_ERROR'
  | 'UNSUPPORTED_BY_ROBLOX_API'
  | 'UNSUPPORTED_FORMAT'
  | 'ROBLOX_API_ERROR'
  | 'CONFLICT'
  | 'NOT_IMPLEMENTED'
  | 'INTERNAL_ERROR';

export class AppError extends Error {
  constructor(
    public readonly code: ErrorCode,
    message: string,
    public readonly statusCode: number = 400,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export function httpStatus(code: ErrorCode): number {
  switch (code) {
    case 'UNAUTHENTICATED': return 401;
    case 'FORBIDDEN': return 403;
    case 'INSUFFICIENT_SCOPE': return 403;
    case 'NOT_FOUND': return 404;
    case 'CONFLICT': return 409;
    case 'NOT_IMPLEMENTED': return 501;
    case 'UNSUPPORTED_BY_ROBLOX_API': return 422;
    case 'UNSUPPORTED_FORMAT': return 415;
    case 'ROBLOX_API_ERROR': return 502;
    default: return 400;
  }
}
