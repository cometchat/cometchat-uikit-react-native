/**
 * A translated error message plus the SDK/API reason under it. The reason is usually English, but
 * integrators use these screens to check their credentials and need to see what actually failed
 * (wrong region, bad App ID, network).
 */
export const withReason = (message: string, error: unknown): string => {
  const reason = (error as { message?: unknown } | null)?.message;
  return typeof reason === 'string' && reason.trim() ? `${message}\n${reason}` : message;
};
