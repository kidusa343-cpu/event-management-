import type { Metadata } from 'next';
import { AccountPanel } from '@/components/AccountPanel';

export const metadata: Metadata = { title: 'Account' };

export default function AccountPage() {
  return (
    <div className="container section section--narrow">
      <p className="eyebrow">Account</p>
      <h1 className="display display--dark">Account</h1>
      <AccountPanel />
    </div>
  );
}
