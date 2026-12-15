import { publicUrlWarning } from './public-url';

describe('PUBLIC_URL', () => {
  it('попереджає, коли вказує на сам API (Render)', () => {
    expect(
      publicUrlWarning('https://mediscan-demo-api.onrender.com', 'mediscan-demo-api.onrender.com'),
    ).toMatch(/Vercel/);
  });

  it('адреса Vercel або локальний запуск: без попередження', () => {
    expect(publicUrlWarning('https://mediscan-demo.vercel.app', 'mediscan-demo-api.onrender.com')).toBeNull();
    expect(publicUrlWarning('http://localhost:5173', undefined)).toBeNull();
  });
});
