import { RecordsBoard } from '@/components/workspace/RecordsBoard';
import { getActivity, getPlan, getRecords } from '@/lib/server-api';
import { relativeTime } from '@/lib/workspace-format';
import { loadSection } from '@/lib/workspace-server';

export default async function RecordsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [records, activity, plan] = await loadSection(id, () => Promise.all([getRecords(id), getActivity(id), getPlan(id)]));
  const items = plan.items.map((i) => ({ id: i.id, title: i.title }));
  const now = new Date();
  return (
    <>
      <div className="ws-head">
        <div>
          <h2>My Records</h2>
          <p>Booking confirmations, vendor details, receipts, invoices, contracts and other documents, with every price change and decision. Only real records appear here: confirmations come from actual confirmed bookings; receipts and invoices are the files you upload.</p>
        </div>
      </div>
      <div className="ws-grid">
        <div className="ws-span-8 ws-stack"><RecordsBoard records={records} items={items} /></div>
        <section className="ws-card ws-span-4" aria-labelledby="activity-title">
          <h3 id="activity-title" className="ws-card__title">Activity</h3>
          {activity.length === 0 ? (
            <p className="ws-muted">Nothing yet.</p>
          ) : (
            <ul className="ws-list">
              {activity.map((a) => (
                <li key={a.id} className="ws-muted"><strong>{a.actor?.displayName ?? 'Former member'}</strong> — {a.summary} · {relativeTime(a.createdAt, now)}</li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
