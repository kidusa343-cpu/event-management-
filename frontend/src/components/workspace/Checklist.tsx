'use client';

import Link from 'next/link';
import { useRef, useState } from 'react';
import {
  TASK_PRIORITIES,
  TASK_STATUSES,
  TASK_STATUS_LABELS,
  checklistSummary,
  recommendationFor,
  type Task,
  type TaskPriority,
  type TaskStatus,
  type UpdateTaskInput,
} from '@event-platform/shared';
import { myPlanningHref, recommendationHref } from '@/lib/planning';
import { workspaceApi } from '@/lib/workspace-api';
import { fieldText, namesList, shortDate } from '@/lib/workspace-format';
import { useWorkspace } from './WorkspaceContext';

interface Person { id: string; displayName: string }
interface Removed { key: string; title: string }

const PRIORITY_LABELS: Readonly<Record<TaskPriority, string>> = { LOW: 'Low', NORMAL: 'Normal', HIGH: 'High' };

/** A change shown at once, until the refreshed page brings the item with a newer version. */
interface Change {
  /** The version of the item on the page that was changed. */
  from: number;
  /** The latest version the server told us, for the next change. */
  version: number;
  busy: boolean;
  status?: TaskStatus;
  gone?: boolean;
}

function completionText(by: NonNullable<Task['completedBy']>): string {
  switch (by.kind) {
    case 'BOOKED': return `Booked: ${namesList(by.names)}`;
    case 'OWN': return `Arranged by you: ${namesList(by.names)}`;
    case 'CHOSEN': return `In My Choices, not booked yet: ${namesList(by.names)}`;
    case 'GUESTS': return 'You have started your guest list';
    case 'BUDGET': return 'Your budget is set';
    case 'SCHEDULE': return 'You have started your schedule';
  }
}

const DETAILS = { title: 'the title', notes: 'the notes', dueDate: 'the date', priority: 'the priority', assigneeId: 'who does it', remind: 'the reminder' } as const;
type Detail = keyof typeof DETAILS;
/** An item's details as the fields of the form hold them. */
const detailsOf = (t: Task): Record<Detail, string> => ({
  title: t.title,
  notes: t.notes ?? '',
  dueDate: t.dueDate ?? '',
  priority: t.priority,
  assigneeId: t.assignee?.id ?? '',
  remind: t.remindAt?.slice(0, 16) ?? '',
});

/** Everything beyond the tick: a date, somebody to do it, notes, a reminder, the finer states and steps. */
function DetailsForm({ task, parentId, assignees, onDone }: { task?: Task; parentId?: string; assignees: readonly Person[]; onDone: () => void }) {
  const { workspace, userId, can, save } = useWorkspace();
  const [error, setError] = useState<string | null>(null);
  // What the form started from: only what the customer changes is sent, so nobody else's change is undone unseen.
  const [seen, setSeen] = useState(() => (task ? detailsOf(task) : null));
  const manage = can('tasks:manage');
  const p = task?.id ?? `${parentId}-step`;

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const title = fieldText(f, 'title');
    if (!title) return setError('Give the task a title.');
    setError(null);
    const remind = fieldText(f, 'remind');
    const body = {
      title,
      notes: fieldText(f, 'notes'),
      dueDate: fieldText(f, 'dueDate'),
      priority: String(f.get('priority')) as TaskPriority,
      assigneeId: manage ? fieldText(f, 'assigneeId') : userId,
      remindAt: remind ? new Date(`${remind}:00Z`).toISOString() : null,
    };
    let r: unknown;
    if (task && seen) {
      const now = detailsOf(task);
      const field = (k: Detail) => fieldText(f, k) ?? '';
      const mine = (Object.keys(DETAILS) as Detail[]).filter((k) => field(k) !== seen[k] && field(k) !== now[k]);
      const theirs = mine.filter((k) => now[k] !== seen[k]);
      if (theirs.length > 0) {
        setSeen({ ...seen, ...Object.fromEntries(theirs.map((k) => [k, now[k]])) });
        return setError(`Someone else changed ${namesList(theirs.map((k) => DETAILS[k]), theirs.length)} meanwhile. Save again to use yours instead.`);
      }
      const status = String(f.get('status')) as TaskStatus;
      const update: UpdateTaskInput = {
        ...Object.fromEntries(mine.map((k) => (k === 'remind' ? ['remindAt', body.remindAt] : [k, body[k]]))),
        ...(status !== task.status ? { status } : {}), // the choice below follows the item, so this is the customer's own
        version: task.version,
      };
      if (Object.keys(update).length === 1) return onDone();
      r = await save(() => workspaceApi.updateTask(workspace.id, task.id, update), { toast: 'Saved' });
    } else {
      r = await save(() => workspaceApi.addTask(workspace.id, { ...body, parentId: parentId! }), { toast: `${title} added` });
    }
    if (r) onDone();
  }

  return (
    <form className="ws-form ws-check__form" onSubmit={onSubmit} aria-label={task ? `Details of ${task.title}` : 'Add a step'} noValidate>
      <div className="ws-form__grid">
        <div className="field"><label htmlFor={`${p}-t`}>Task</label><input id={`${p}-t`} name="title" defaultValue={task?.title ?? ''} maxLength={200} required /></div>
        <div className="field"><label htmlFor={`${p}-d`}>Due <span className="ws-muted">(optional)</span></label><input id={`${p}-d`} name="dueDate" type="date" defaultValue={task?.dueDate ?? ''} /></div>
        {manage && (
          <div className="field">
            <label htmlFor={`${p}-a`}>Who’s doing it <span className="ws-muted">(optional)</span></label>
            <select id={`${p}-a`} name="assigneeId" defaultValue={task?.assignee?.id ?? ''}>
              <option value="">Nobody yet</option>
              {assignees.map((m) => <option key={m.id} value={m.id}>{m.displayName}</option>)}
            </select>
          </div>
        )}
        <div className="field"><label htmlFor={`${p}-r`}>Reminder <span className="ws-muted">(optional)</span></label><input id={`${p}-r`} name="remind" type="datetime-local" defaultValue={task?.remindAt ? task.remindAt.slice(0, 16) : ''} /></div>
        <div className="field">
          <label htmlFor={`${p}-p`}>Priority</label>
          <select id={`${p}-p`} name="priority" defaultValue={task?.priority ?? 'NORMAL'}>
            {TASK_PRIORITIES.map((x) => <option key={x} value={x}>{PRIORITY_LABELS[x]}</option>)}
          </select>
        </div>
        {task && (
          <div className="field">
            <label htmlFor={`${p}-s`}>Status</label>
            <select key={task.status} id={`${p}-s`} name="status" defaultValue={task.status}>
              {TASK_STATUSES.map((s) => <option key={s} value={s}>{TASK_STATUS_LABELS[s]}</option>)}
            </select>
          </div>
        )}
      </div>
      <div className="field"><label htmlFor={`${p}-n`}>Notes <span className="ws-muted">(optional)</span></label><textarea id={`${p}-n`} name="notes" defaultValue={task?.notes ?? ''} maxLength={2000} /></div>
      {error && <p className="field-error" role="alert">{error}</p>}
      <div className="ws-form__actions">
        <button type="submit" className="button button--primary button--small">{task ? 'Save' : 'Add'}</button>
        <button type="button" className="button button--ghost button--small" onClick={onDone}>Cancel</button>
      </div>
    </form>
  );
}

interface RowProps {
  task: Task;
  steps: readonly Task[];
  assignees: readonly Person[];
  readOnly: boolean;
  onTick: (task: Task, done: boolean) => void;
  onRemove: (task: Task) => void;
}

function Row({ task, steps, assignees, readOnly, onTick, onRemove }: RowProps) {
  const { workspace, userId, can } = useWorkspace();
  const [open, setOpen] = useState<'details' | 'step' | null>(null);
  const manage = !readOnly && can('tasks:manage');
  const mine = task.assignee?.id === userId;
  const work = manage || (!readOnly && mine && can('tasks:work-assigned'));
  const done = task.status === 'DONE';
  const recommendation = task.suggestedKey ? recommendationFor(task.suggestedKey) : undefined;
  const href = recommendation && !readOnly ? recommendationHref(workspace.id, recommendation) : null;
  const facts = [
    task.status === 'IN_PROGRESS' || task.status === 'NOT_NEEDED' ? TASK_STATUS_LABELS[task.status] : null,
    task.priority === 'NORMAL' ? null : PRIORITY_LABELS[task.priority],
    task.dueDate ? `Due ${shortDate(task.dueDate)}` : null,
    task.assignee ? (mine ? 'You' : task.assignee.displayName) : null,
  ].filter((x) => x !== null);
  const note = task.completedBy ? completionText(task.completedBy) : done ? null : (recommendation?.hint ?? null);

  return (
    <li className="ws-check" data-status={task.status}>
      <div className="ws-check__main">
        <label className="ws-check__label">
          <input type="checkbox" id={`check-${task.id}`} className="ws-check__box" title={done ? 'Mark as not done' : 'Mark as done'} checked={done} disabled={!work} onChange={(e) => onTick(task, e.target.checked)} />
          <span className="ws-check__title">{task.title}</span>
        </label>
        <div className="ws-check__notes">
          {note && <p>{note}</p>}
          {facts.length > 0 && <p>{facts.join(' · ')}</p>}
          {task.notes && <p className="ws-check__own">{task.notes}</p>}
        </div>
        <div className="ws-check__actions">
          {done && (task.completedBy?.kind === 'BOOKED' || task.completedBy?.kind === 'CHOSEN' || task.completedBy?.kind === 'OWN') && (
            <Link prefetch={false} href={myPlanningHref(workspace.id)} className="link-button">See it in My Planning</Link>
          )}
          {!done && task.status !== 'NOT_NEEDED' && href && (
            <Link prefetch={false} href={href} className="link-button ws-check__go">
              {recommendation!.cta}
              <span className="ws-check__arrow" aria-hidden="true"><svg viewBox="0 0 24 24" focusable="false"><path d="M5 12h14M13 6l6 6-6 6" /></svg></span>
            </Link>
          )}
          {manage && <button type="button" className="link-button" aria-label={`Details of ${task.title}`} aria-expanded={open === 'details'} onClick={() => setOpen(open === 'details' ? null : 'details')}>Details</button>}
          {!task.parentId && work && (open === 'details' || !manage) && (
            <button type="button" className="link-button" aria-label={`Add a step to ${task.title}`} onClick={() => setOpen('step')}>Add a step</button>
          )}
          {manage && (
            <button type="button" className="ws-check__remove" aria-label={`Remove ${task.title}`} title="Remove" onClick={() => onRemove(task)}>
              <span aria-hidden="true">×</span>
            </button>
          )}
        </div>
      </div>
      {open === 'details' && manage && <DetailsForm task={task} assignees={assignees} onDone={() => setOpen(null)} />}
      {open === 'step' && work && <DetailsForm parentId={task.id} assignees={assignees} onDone={() => setOpen(null)} />}
      {steps.length > 0 && (
        <ul className="ws-checks ws-checks--steps" aria-label={`Steps of ${task.title}`}>
          {steps.map((s) => <Row key={s.id} task={s} steps={[]} assignees={assignees} readOnly={readOnly} onTick={onTick} onRemove={onRemove} />)}
        </ul>
      )}
    </li>
  );
}

/** One line: a word and Enter. A helper's goes to the owner as a suggestion. */
function AddItem() {
  const { workspace, can, save } = useWorkspace();
  const field = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const manage = can('tasks:manage');
  const label = manage ? 'Add something of your own' : 'Suggest something for the checklist';

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const title = field.current!.value.trim();
    if (!title || busy) return;
    setBusy(true);
    const r = manage
      ? await save(() => workspaceApi.addTask(workspace.id, { title }), { toast: `${title} added` })
      : await save(() => workspaceApi.suggest(workspace.id, { kind: 'TASK', title: `Add the task “${title}”`, proposal: { type: 'TASK', task: { title } } }), { toast: 'Suggestion sent to the owner' });
    setBusy(false);
    if (r) field.current!.value = '';
    field.current!.focus();
  }

  return (
    <form className="ws-check-add" onSubmit={onSubmit}>
      <label htmlFor="check-add" className="visually-hidden">{label}</label>
      <input id="check-add" ref={field} type="text" autoComplete="off" placeholder={`${label}…`} maxLength={manage ? 200 : 120} />
      <button type="submit" className="button button--secondary button--small" aria-disabled={busy}>{manage ? 'Add' : 'Suggest'}</button>
    </form>
  );
}

function RemovedRecommendations({ removed }: { removed: readonly Removed[] }) {
  const { workspace, save } = useWorkspace();
  return (
    <details className="ws-more">
      <summary>Removed recommendations ({removed.length})</summary>
      <ul className="ws-chips">
        {removed.map((r) => (
          <li key={r.key}>
            <button type="button" className="chip" aria-label={`Put back ${r.title}`} onClick={() => void save(() => workspaceApi.addSuggestedTasks(workspace.id, [r.key]), { toast: `${r.title} is back on your checklist` })}>
              <span aria-hidden="true">+ </span>{r.title}
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}

function Summary({ items }: { items: readonly Task[] }) {
  const { done, left, total } = checklistSummary(items);
  if (total === 0) return null;
  const text = `${done.length} of ${total} done`;
  const list = (label: string, titles: readonly string[], isDone: boolean) => titles.length > 0 && (
    <div className="ws-check-summary__part">
      <h4 id={`check-${isDone ? 'done' : 'left'}`}>{label}</h4>
      <ul className="ws-steps" aria-labelledby={`check-${isDone ? 'done' : 'left'}`}>
        {titles.map((t, i) => <li key={`${t}-${i}`} data-done={isDone}>{t}</li>)}
      </ul>
    </div>
  );
  return (
    <section className="ws-card ws-check-summary" aria-label="Summary">
      <h3 aria-live="polite">{left.length === 0 ? 'Everything is taken care of' : text}</h3>
      <progress className="ws-progress" max={total} value={done.length} aria-label={text} />
      <div className="ws-check-summary__parts">
        {list('Completed', done, true)}
        {list('Still to do', left, false)}
      </div>
    </section>
  );
}

/**
 * The checklist of one event: what its kind commonly needs next to the customer's own tasks. Items tick
 * themselves off when they are chosen or booked (the API works that out); a tick by hand always counts.
 */
export function Checklist({ tasks, removed, assignees }: { tasks: readonly Task[]; removed: readonly Removed[]; assignees: readonly Person[] }) {
  const { workspace, userId, can, save, notify } = useWorkspace();
  const [changes, setChanges] = useState<Readonly<Record<string, Change>>>({});
  const [onlyMine, setOnlyMine] = useState(false);
  const readOnly = workspace.status === 'ARCHIVED';
  const manage = !readOnly && can('tasks:manage');

  const changeOf = (t: Task) => (changes[t.id]?.from === t.version ? changes[t.id] : undefined);
  const put = (id: string, change: Change | null) => setChanges(({ [id]: _, ...rest }) => (change ? { ...rest, [id]: change } : rest));
  const items = tasks.filter((t) => !changeOf(t)?.gone).map((t) => {
    const { status, version } = changeOf(t) ?? {};
    return status ? { ...t, status, version: version!, completedBy: null } : t;
  });
  const onPage = (id: string) => tasks.find((t) => t.id === id)!;

  async function setStatus(item: Task, status: TaskStatus) {
    const shown = onPage(item.id);
    const before = changeOf(shown);
    if (before?.busy) return;
    const from = shown.version;
    const version = before?.version ?? from;
    put(item.id, { from, version, busy: true, status });
    const r = await save(() => workspaceApi.updateTask(workspace.id, item.id, { status, version }));
    put(item.id, r ? { from, version: r.version, busy: false, status } : null);
    if (r && status === 'DONE') {
      notify(`${item.title} is done`, async () => {
        const back = await workspaceApi.updateTask(workspace.id, item.id, { status: item.status, version: r.version });
        put(item.id, { from, version: back.version, busy: false, status: item.status });
        return back;
      });
    }
  }

  async function remove(item: Task) {
    const { version: from } = onPage(item.id);
    put(item.id, { from, version: from, busy: true, gone: true });
    const ok = await save(async () => { await workspaceApi.removeTask(workspace.id, item.id); return true; });
    if (!ok) return put(item.id, null);
    notify(`${item.title} removed`, async () => {
      await workspaceApi.restoreTask(workspace.id, item.id);
      put(item.id, null);
    });
  }

  const stepsOf = (id: string) => items.filter((t) => t.parentId === id);
  const isMine = (t: Task) => t.assignee?.id === userId || stepsOf(t.id).some((s) => s.assignee?.id === userId);
  const top = items.filter((t) => t.parentId === null);
  const shared = !readOnly && can('tasks:work-assigned') && items.some((t) => t.assignee !== null);
  const shown = shared && onlyMine ? top.filter(isMine) : top;

  return (
    <div className="ws-stack">
      {shared && (
        <div className="ws-row" role="group" aria-label="Show">
          <button type="button" className="chip" aria-pressed={!onlyMine} onClick={() => setOnlyMine(false)}>Everything</button>
          <button type="button" className="chip" aria-pressed={onlyMine} onClick={() => setOnlyMine(true)}>Mine</button>
        </div>
      )}
      <div className="ws-card ws-checklist">
        {shown.length > 0 ? (
          <ul className="ws-checks">
            {shown.map((t) => (
              <Row key={t.id} task={t} steps={stepsOf(t.id)} assignees={assignees} readOnly={readOnly} onTick={(x, done) => void setStatus(x, done ? 'DONE' : 'TODO')} onRemove={(x) => void remove(x)} />
            ))}
          </ul>
        ) : (
          <div className="ws-empty">
            <h3>{top.length > 0 ? 'Nothing here is yours yet' : 'Your checklist is empty'}</h3>
            <p>{top.length > 0 ? 'Items that are given to you appear here.' : 'Everything you add for this event appears here.'}</p>
          </div>
        )}
        {!readOnly && (manage || can('suggestions:create')) && <AddItem />}
        {manage && removed.length > 0 && <RemovedRecommendations removed={removed} />}
      </div>
      <Summary items={items} />
    </div>
  );
}
