import type { Metadata } from 'next';
import Link from 'next/link';
import { AuthShell } from '@/components/AuthShell';
import { RegisterForm } from '@/components/RegisterForm';

export const metadata: Metadata = { title: 'Create account' };

export default function RegisterPage() {
  return (
    <AuthShell title="Begin with the place" lede="Create an account to shortlist venues and send booking requests." image="/venues/skyline-lake-terrace/1.jpg">
      <h1 className="auth__heading">Create account</h1>
      <RegisterForm />
      <p className="auth__switch">Already have an account? <Link href="/login">Sign in</Link></p>
    </AuthShell>
  );
}
