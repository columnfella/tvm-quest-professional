import type { Metadata, Viewport } from 'next';
import { Inter, JetBrains_Mono } from 'next/font/google';
import { loadCourse } from '@/lib/content';
import 'katex/dist/katex.min.css';
import './globals.css';

// Self-hosted by Next.js at build time: no render-blocking request to Google, no layout shift.
const body = Inter({ subsets: ['latin'], display: 'swap', variable: '--font-body' });
const mono = JetBrains_Mono({ weight: '500', subsets: ['latin'], display: 'swap', variable: '--font-mono' });

export function generateMetadata(): Metadata {
  const c = loadCourse();
  return { title: c.title, description: c.tagline || c.subtitle || `Practice ${c.title}` };
}

export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: [{ media: '(prefers-color-scheme: light)', color: '#ffffff' }, { media: '(prefers-color-scheme: dark)', color: '#0f141b' }] };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${body.variable} ${mono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
