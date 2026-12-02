// A failed API call, with the server's own message (e.g. "Only 2 left of Sunset Lamp") so screens can show it.
// Its own file so the in-memory fake (src/mocks/api.ts) can throw the same class.
export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
