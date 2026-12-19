import type { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: '*', allow: '/', disallow: ['/api/', '/thank-you', '/admin', '/login', '/dashboard', '/unsubscribe', '/d/'] }],
    sitemap: 'https://clickminemedia.com/sitemap.xml',
  };
}
