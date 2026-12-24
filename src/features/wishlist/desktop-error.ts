/** Electron prefixes errors that cross IPC; show only the message written for the user. */
export function desktopErrorMessage(error: unknown, fallback: string): string {
  if (!(error instanceof Error)) return fallback;
  return error.message.replace(/^Error invoking remote method '[^']*': (?:\w*Error: )?/, "") || fallback;
}
