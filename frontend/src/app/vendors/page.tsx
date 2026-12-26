import { redirect } from 'next/navigation';

/** Vendors are browsed by category on the Explore hub. */
export default function VendorsIndex() {
  redirect('/explore');
}
