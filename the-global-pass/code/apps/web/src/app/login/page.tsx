import type { Metadata } from 'next';
import { LoginScreen } from './login-screen';

export const metadata: Metadata = { title: 'Sign in' };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string; agency?: string }> }) {
  const { next, error, agency } = await searchParams;
  return <LoginScreen next={next} ssoFailed={error === 'sso'} agency={/^[a-z0-9-]{3,63}$/.test(agency ?? '') ? agency! : ''} apiUrl={process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000'} />;
}
