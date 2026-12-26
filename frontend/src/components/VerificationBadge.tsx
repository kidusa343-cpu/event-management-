import type { VendorVerification } from '@event-platform/shared';
import { VERIFICATION_LABELS } from '@/lib/vendor-format';

/** Verification is only ever granted by the platform; sample listings are never verified. */
export function VerificationBadge({ status, className = '' }: { status: VendorVerification; className?: string }) {
  return <span className={`verification-badge ${className}`.trim()} data-status={status}>{VERIFICATION_LABELS[status]}</span>;
}
