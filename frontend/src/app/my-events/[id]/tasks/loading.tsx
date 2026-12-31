const ROWS = [1, 2, 3, 4, 5, 6, 7];

/**
 * Shown the moment Checklist is pressed, until the list itself is there. Without it the previous page stays as it was,
 * for seconds when the database has been asleep, and the press seems to do nothing.
 */
export default function ChecklistLoading() {
  return (
    <>
      <div className="ws-head">
        <div>
          <h2>Checklist</h2>
          <p role="status">Opening your checklist…</p>
        </div>
      </div>
      <div className="ws-card ws-checklist" aria-hidden="true">
        <ul className="ws-checks ws-checks--wait">
          {ROWS.map((n) => <li key={n} className="ws-check"><span /><span /></li>)}
        </ul>
      </div>
    </>
  );
}
