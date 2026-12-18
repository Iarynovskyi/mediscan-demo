import { CLIENT_IP_HEADER, PROXY_AUTH_HEADER, proxied } from './middleware';

const SECRET = 's'.repeat(40);

function upstream(res: Response) {
  const h = res.headers;
  const keys = (h.get('x-middleware-override-headers') ?? '').split(',');
  const get = (k: string) => (keys.includes(k) ? h.get(`x-middleware-request-${k}`) : null);
  return { target: h.get('x-middleware-rewrite'), get, keys };
}

describe('edge-проксі /api/*', () => {
  it('переписує на Render зі шляхом і query; IP від Vercel і підпис замінюють браузерні', () => {
    const req = new Request('https://mediscan.vercel.app/api/studies?page=2', {
      method: 'POST',
      headers: {
        'x-real-ip': '203.0.113.7',
        [CLIENT_IP_HEADER]: '1.2.3.4',
        [PROXY_AUTH_HEADER]: 'forged',
        cookie: 'ms_session=abc',
        'x-csrf-token': 't',
      },
    });
    const u = upstream(proxied(req, SECRET, 'https://api.example.com'));
    expect(u.target).toBe('https://api.example.com/api/studies?page=2');
    expect(u.get(CLIENT_IP_HEADER)).toBe('203.0.113.7');
    expect(u.get(PROXY_AUTH_HEADER)).toBe(SECRET);
    expect(u.get('cookie')).toBe('ms_session=abc');
    expect(u.get('x-csrf-token')).toBe('t');
  });

  it('без IP від Vercel браузерний X-Client-IP не пересилається', () => {
    const req = new Request('https://x.vercel.app/api/auth/login', {
      headers: { [CLIENT_IP_HEADER]: '1.2.3.4' },
    });
    const u = upstream(proxied(req, SECRET, 'https://api.example.com'));
    expect(u.keys).not.toContain(CLIENT_IP_HEADER);
  });

  it('без PROXY_SECRET: 503, на API не йде', async () => {
    const res = proxied(new Request('https://x.vercel.app/api/me'), undefined);
    expect(res.status).toBe(503);
    expect(res.headers.get('x-middleware-rewrite')).toBeNull();
    expect((await res.json()).code).toBe('PROXY_MISCONFIGURED');
  });
});
