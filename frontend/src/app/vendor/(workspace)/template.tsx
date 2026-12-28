import type { ReactNode } from 'react';

/** Each vendor page arrives with the same short fade and rise as the rest of the platform. */
export default function VendorTemplate({ children }: { children: ReactNode }) {
  return <div className="page-enter">{children}</div>;
}
