import { redirect } from 'next/navigation';
import { vendorLinks } from '@/lib/business';

/** The old address of booking and availability management. Everything it did now lives on the vendor website. */
export default function ManagePage() {
  redirect(vendorLinks.dashboard);
}
