import type { Metadata } from 'next';
import Link from 'next/link';
import { AuthShell } from '@/components/AuthShell';
import { ForgotPasswordForm } from '@/components/ForgotPasswordForm';
import { emailIsOff, supportContact } from '@/lib/email';

export const metadata: Metadata = { title: 'Forgot password' };

/** Without email a new password starts with a message to the operator, who makes the link (deployment.md). */
function AskForLink() {
  const contact = supportContact();
  return (
    <>
      <p>
        We don’t send emails, so we can’t reset your password from this page. Please contact{' '}
        {contact === null ? 'the team that runs this site' : /^\S+@\S+$/.test(contact) ? <a href={`mailto:${contact}`}>{contact}</a> : <strong>{contact}</strong>}.
      </p>
      <p className="field-hint">Tell us the email address of your account. Once we know that it’s yours, you’ll get a link to choose a new password.</p>
    </>
  );
}

export default function ForgotPasswordPage() {
  const off = emailIsOff();
  return (
    <AuthShell title="Reset your password" lede={off ? 'We will help you back in.' : 'We will email you a single-use link.'} image="/venues/villa-serena/2.jpg">
      <h1 className="auth__heading">Forgot password</h1>
      {off ? <AskForLink /> : <ForgotPasswordForm />}
      <p className="auth__switch"><Link href="/login">Back to sign in</Link></p>
    </AuthShell>
  );
}
