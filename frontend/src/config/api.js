export const API = import.meta.env.VITE_API_URL || 'http://localhost:3000';

export function buildSignedUrl(path, token) {
  return `${API}${path}?token=${encodeURIComponent(token || '')}`;
}
