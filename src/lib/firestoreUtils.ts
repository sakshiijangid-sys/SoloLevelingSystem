export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
}

function isZodErrorLike(error: unknown): error is { issues: Array<{ path?: unknown[]; message?: string }> } {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    (error as { name?: unknown }).name === 'ZodError' &&
    'issues' in error &&
    Array.isArray((error as { issues?: unknown }).issues)
  );
}

function getErrorCode(error: unknown): string {
  return typeof error === 'object' && error !== null && 'code' in error
    ? String((error as { code?: unknown }).code)
    : '';
}

export function getFriendlyFirestoreError(error: unknown): string {
  if (isZodErrorLike(error)) {
    const firstIssue = error.issues[0];
    return firstIssue?.message || 'Please check the entered details and try again.';
  }

  const errCode = getErrorCode(error);
  const errMsg = error instanceof Error ? error.message : String(error);

  if (
    errCode === 'unavailable' ||
    errMsg.includes('unavailable') ||
    errMsg.includes('Could not reach Cloud Firestore backend') ||
    errMsg.includes('the client is offline')
  ) {
    return 'Database is temporarily unavailable. Check your connection and try again.';
  }

  switch (errCode) {
    case 'permission-denied':
      return 'Access denied. Please make sure you are signed in to your account.';
    case 'unauthenticated':
      return 'Your session has expired. Please sign in again.';
    case 'invalid-argument':
      return 'Some entered fields are invalid. Please review the form and try again.';
    case 'failed-precondition':
      return 'The request could not be completed due to a database precondition.';
    case 'not-found':
      return 'The requested record could not be found.';
    case 'already-exists':
      return 'This record already exists.';
    case 'resource-exhausted':
      return 'Too many requests right now. Please wait a moment and try again.';
    case 'deadline-exceeded':
      return 'The request timed out. Please try again.';
    default:
      return 'Request could not be completed. Please try again.';
  }
}

export function handleFirestoreError(error: unknown, operationType: OperationType, _path: string | null) {
  const errCode = getErrorCode(error);
  const errMsg = error instanceof Error ? error.message : String(error);
  const friendlyMessage = getFriendlyFirestoreError(error);

  if (isZodErrorLike(error)) {
    const safeFields = error.issues
      .map(issue => (Array.isArray(issue.path) && issue.path.length ? issue.path.join('.') : 'field'))
      .join(', ');
    console.warn(`Validation error (${operationType}): ${safeFields}`);
    throw new Error(friendlyMessage);
  }

  const errInfo: FirestoreErrorInfo = {
    error: friendlyMessage,
    operationType,
    path: null,
  };

  if (
    errCode === 'unavailable' ||
    errMsg.includes('unavailable') ||
    errMsg.includes('Could not reach Cloud Firestore backend') ||
    errMsg.includes('the client is offline')
  ) {
    console.warn('Database temporarily unavailable.');
    return;
  }

  if (errCode === 'permission-denied') {
    console.warn('Access denied.');
    return;
  }

  console.error('Database error:', errCode || errInfo.error);
  throw new Error(errInfo.error);
}
