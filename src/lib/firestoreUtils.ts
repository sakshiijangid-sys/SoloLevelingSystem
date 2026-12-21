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

export function handleFirestoreError(error: unknown, operationType: OperationType, _path: string | null) {
  const errMsg = error instanceof Error ? error.message : String(error);
  const errCode = typeof error === 'object' && error !== null && 'code' in error ? String((error as { code?: unknown }).code) : '';

  const errInfo: FirestoreErrorInfo = {
    error: errCode === 'permission-denied' ? 'Access denied.' : 'Request could not be completed.',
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
