/** Web (Testplattform): keine Absturzberichte. */
export function stripQuery(url: string): string {
  return url.replace(/[?#].*$/, '');
}
export function initCrashReporting(): void {}
export function wrapRoot<P extends object>(component: React.ComponentType<P>): React.ComponentType<P> {
  return component;
}
export function reportError(_error: unknown, _context?: string): void {}
export function crashReportingAvailable(): boolean {
  return false;
}
