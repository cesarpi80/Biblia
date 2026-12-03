import type { Metadata } from 'next';
import { LegalDocument, legalTitle } from '@/components/LegalDocument';

export async function generateMetadata(): Promise<Metadata> {
  return { title: await legalTitle('terms') };
}

export default function TermsPage() {
  return <LegalDocument kind="terms" />;
}
