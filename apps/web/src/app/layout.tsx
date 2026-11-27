import type { Metadata } from 'next';
import { Inter, Source_Serif_4 } from 'next/font/google';
import type { ReactNode } from 'react';
import { I18nProvider } from '@/components/I18nProvider';
import { getLocale, getT } from '@/lib/i18n';
import { tokensCss } from '@/lib/tokens-css';
import './globals.css';

const inter = Inter({ subsets: ['latin'], variable: '--font-ui' });
const sourceSerif = Source_Serif_4({ subsets: ['latin'], variable: '--font-scripture' });

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t('common.appName') };
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  const locale = await getLocale();
  return (
    <html lang={locale} className={`${inter.variable} ${sourceSerif.variable}`}>
      <head>
        <style>{tokensCss()}</style>
      </head>
      <body>
        <I18nProvider locale={locale}>{children}</I18nProvider>
      </body>
    </html>
  );
}
