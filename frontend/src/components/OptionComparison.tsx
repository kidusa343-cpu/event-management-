import Link from 'next/link';
import { VENDOR_CATEGORY_INFO, type VendorDetail } from '@event-platform/shared';
import { marketLinks } from '@/lib/market-links';
import { compareOptions, optionWords } from '@/lib/vendor-options';

/**
 * A vendor's options side by side — price, seats or guests, and every detail any of them lists — with
 * a link to choose each one. Scrolls sideways on small screens rather than squeezing the columns.
 */
export function OptionComparison({ vendor, base = '' }: { vendor: Pick<VendorDetail, 'slug' | 'category' | 'currency' | 'services'>; base?: string }) {
  const info = VENDOR_CATEGORY_INFO[vendor.category];
  const words = optionWords(vendor.category);
  const table = compareOptions(vendor.services, vendor.category, vendor.currency, info.capacityLabel);
  return (
    <div className="compare" role="region" aria-label={`${words.compare}, scrollable`} tabIndex={0}>
      <table className="compare__table">
        <caption className="visually-hidden">{words.compare}</caption>
        <thead>
          <tr>
            <td className="compare__corner" />
            {table.columns.map((c) => (
              <th key={c.slug} scope="col" className="compare__option">{c.name}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row) => (
            <tr key={row.label}>
              <th scope="row" className="compare__label">{row.label}</th>
              {row.values.map((value, i) => (
                <td key={table.columns[i]!.slug} className={value === '—' ? 'compare__missing' : undefined}>{value}</td>
              ))}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td className="compare__corner" />
            {table.columns.map((c) => (
              <td key={c.slug}>
                <Link prefetch={false} href={marketLinks(base).option(vendor.slug, c.slug)} className="button button--ghost button--small" aria-label={`Choose ${c.name}`}>
                  Choose
                </Link>
              </td>
            ))}
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
