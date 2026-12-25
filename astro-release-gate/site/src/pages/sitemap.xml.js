import { getAbsoluteLocaleUrl } from 'astro:i18n';

export function GET() {
  const entries = ['en', 'vi']
    .map((locale) => `<url><loc>${getAbsoluteLocaleUrl(locale)}</loc></url>`)
    .join('');
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${entries}</urlset>`, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8' },
  });
}
