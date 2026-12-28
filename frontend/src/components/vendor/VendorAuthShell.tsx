import type { ReactNode } from 'react';
import { Picture } from '@/components/Picture';

/** One photograph beside one short form. */
export function VendorAuthShell({ title, lede, photo, children }: { title: string; lede: string; photo: string; children: ReactNode }) {
  return (
    <div className="auth vd-auth">
      <div className="auth__visual vd-auth__visual" aria-hidden="true">
        <Picture src={photo} alt="" sizes="(max-width: 900px) 100vw, 50vw" priority className="vd-auth__photo" />
        <div className="vd-hero__veil" />
        <div className="auth__quote">
          <p className="auth__mark">For vendors</p>
          <p className="display display--medium">{title}</p>
          <p>{lede}</p>
        </div>
      </div>
      <div className="auth__panel"><div className="auth__card">{children}</div></div>
    </div>
  );
}
