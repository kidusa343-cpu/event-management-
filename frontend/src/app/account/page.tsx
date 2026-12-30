import type { Metadata } from 'next';
import { AccountPanel } from '@/components/AccountPanel';
import { emailIsOff } from '@/lib/email';

export const metadata: Metadata = { title: 'Account' };

export default function AccountPage() {
  return (
    <div className="container section section--narrow">
      <p className="eyebrow">Account</p>
      <h1 className="display display--dark">Account</h1>
      <AccountPanel emailOff={emailIsOff()} />
    </div>
  );
}
