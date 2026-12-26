import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="container section section--narrow">
      <p className="eyebrow">404</p>
      <h1 className="display display--dark">Page not found</h1>
      <p><Link href="/venues">Browse venues</Link> or <Link href="/">go to the home page</Link>.</p>
    </div>
  );
}
