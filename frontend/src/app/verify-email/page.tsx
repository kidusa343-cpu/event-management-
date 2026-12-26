import type { Metadata } from 'next';
import { VerifyEmail } from '@/components/VerifyEmail';

export const metadata: Metadata = { title: 'Verify email', referrer: 'no-referrer' };

export default function VerifyEmailPage() {
  return (
    <div className="container section section--narrow">
      <h1 className="display display--dark">Verify email</h1>
      <VerifyEmail />
    </div>
  );
}
