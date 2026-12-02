import { auth } from '../config/firebase';
import { getMe } from '.';

jest.unmock('.'); // the real API module, not the fake every other test uses (jest.setup.js)

describe('apiFetch', () => {
  afterEach(() => Object.assign(auth, { currentUser: null }));

  it('sends the Firebase ID token as a bearer token, never a uid', async () => {
    Object.assign(auth, { currentUser: { getIdToken: async () => 'id-token' } });
    const fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ role: 'customer' })));

    await expect(getMe()).resolves.toEqual({ role: 'customer' });
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(/\/api\/me$/);
    expect(init?.headers).toEqual({ 'Content-Type': 'application/json', Authorization: 'Bearer id-token' });
    fetchMock.mockRestore();
  });

  it('throws on an error status', async () => {
    const fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 401 }));
    await expect(getMe()).rejects.toThrow('GET /api/me failed with 401');
    fetchMock.mockRestore();
  });
});
