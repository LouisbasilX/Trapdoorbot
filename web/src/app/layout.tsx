import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Trapdoorbot',
  description: 'Play Trapdoor Chess and run browser-based self-play experiments.',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
