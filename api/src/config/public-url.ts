export function publicUrlWarning(publicUrl: string, apiHost: string | undefined): string | null {
  if (!apiHost || new URL(publicUrl).hostname !== apiHost) return null;
  return `PUBLIC_URL (${publicUrl}) points to the API itself; set it to the Vercel frontend URL, otherwise the mobile QR leads to "Cannot GET /m"`;
}
