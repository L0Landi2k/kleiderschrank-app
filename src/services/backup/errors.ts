/** Fehler einer Datei-Übertragung (Status 0 = keine Verbindung). */
export class TransferError extends Error {
  constructor(
    public status: number,
    message: string,
    public type?: string,
  ) {
    super(message);
    this.name = 'TransferError';
  }
}
