'use client';

import { useState } from 'react';
import { TASK_PRIORITIES, TASK_STATUSES, TASK_STATUS_LABELS, type Task, type TaskPriority, type TaskStatus } from '@event-platform/shared';
import { workspaceApi } from '@/lib/workspace-api';
import { fieldText, shortDate } from '@/lib/workspace-format';
import { useWorkspace } from './WorkspaceContext';

interface Person { id: string; displayName: string }
interface TaskSuggestion { key: string; title: string; daysBefore: number; dueDate: string | null }

const PRIORITY_LABELS: Readonly<Record<TaskPriority, string>> = { LOW: 'Low', NORMAL: 'Normal', HIGH: 'High' };
type Filter = 'open' | 'mine' | 'all' | 'done';

function TaskForm({ task, parentId, assignees, onDone }: { task?: Task; parentId?: string; assignees: readonly Person[]; onDone: () => void }) {
  const { workspace, userId, can, save } = useWorkspace();
  const [error, setError] = useState<string | null>(null);
  const manage = can('tasks:manage');
  const p = task?.id ?? parentId ?? 'new';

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
      priority: (String(f.get('priority') ?? 'NORMAL') as TaskPriority),
      assigneeId: manage ? fieldText(f, 'assigneeId') : userId,
      remindAt: remind ? new Date(`${remind}:00Z`).toISOString() : null,
    };
    let r: unknown;
    if (task) r = await save(() => workspaceApi.updateTask(workspace.id, task.id, { ...body, version: task.version }), { toast: 'Task saved' });
    else if (manage || parentId) r = await save(() => workspaceApi.addTask(workspace.id, { ...body, ...(parentId ? { parentId } : {}) }), { toast: `${title} added` });
    else r = await save(() => workspaceApi.suggest(workspace.id, { kind: 'TASK', title: `Add the task “${title}”`, proposal: { type: 'TASK', task: body } }), { toast: 'Suggestion sent to the owner' });
    if (r) onDone();
  }

  return (
    <form className="ws-card ws-form" onSubmit={onSubmit} aria-label={task ? `Edit ${task.title}` : parentId ? 'Add a subtask' : 'Add a task'} noValidate>
      <div className="ws-form__grid">
        <div className="field"><label htmlFor={`${p}-t`}>Task</label><input id={`${p}-t`} name="title" defaultValue={task?.title ?? ''} maxLength={200} required /></div>
        <div className="field"><label htmlFor={`${p}-d`}>Due <span className="ws-muted">(optional)</span></label><input id={`${p}-d`} name="dueDate" type="date" defaultValue={task?.dueDate ?? ''} /></div>
        <div className="field">
          <label htmlFor={`${p}-p`}>Priority</label>
          <select id={`${p}-p`} name="priority" defaultValue={task?.priority ?? 'NORMAL'}>
            {TASK_PRIORITIES.map((x) => <option key={x} value={x}>{PRIORITY_LABELS[x]}</option>)}
          </select>
        </div>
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
      </div>
      <div className="field"><label htmlFor={`${p}-n`}>Notes <span className="ws-muted">(optional)</span></label><textarea id={`${p}-n`} name="notes" defaultValue={task?.notes ?? ''} maxLength={2000} /></div>
      {error && <p className="field-error" role="alert">{error}</p>}
      <div className="ws-form__actions">
        <button type="submit" className="button button--primary button--small">{task ? 'Save' : manage || parentId ? 'Add task' : 'Suggest it'}</button>
        <button type="button" className="button button--ghost button--small" onClick={onDone}>Cancel</button>
      </div>
    </form>
  );
}

function TaskRow({ task, subtasks, assignees }: { task: Task; subtasks: readonly Task[]; assignees: readonly Person[] }) {
  const { workspace, userId, can, save, notify } = useWorkspace();
  const [mode, setMode] = useState<'edit' | 'subtask' | null>(null);
  const manage = can('tasks:manage');
  const mine = task.assignee?.id === userId;
  const canWork = manage || (can('tasks:work-assigned') && mine);

  async function setStatus(status: TaskStatus) {
    const previous = task.status;
    const r = await save(() => workspaceApi.updateTask(workspace.id, task.id, { status, version: task.version }));
    if (r && status === 'DONE') notify(`Completed “${task.title}”`, () => workspaceApi.updateTask(workspace.id, task.id, { status: previous, version: r.version }));
  }
  async function remove() {
    const ok = await save(async () => { await workspaceApi.removeTask(workspace.id, task.id); return true; });
    if (ok) notify(`Removed “${task.title}”`, () => workspaceApi.restoreTask(workspace.id, task.id));
  }

  if (mode === 'edit') return <li><TaskForm task={task} assignees={assignees} onDone={() => setMode(null)} /></li>;

  return (
    <li className="ws-task" data-status={task.status}>
      <div className="ws-task__main">
        {canWork ? (
          <>
            <label className="visually-hidden" htmlFor={`st-${task.id}`}>Status of {task.title}</label>
            <select id={`st-${task.id}`} className="ws-task__status" value={task.status} onChange={(e) => void setStatus(e.target.value as TaskStatus)}>
              {TASK_STATUSES.map((s) => <option key={s} value={s}>{TASK_STATUS_LABELS[s]}</option>)}
            </select>
          </>
        ) : (
          <span className="status-pill status-pill--neutral">{TASK_STATUS_LABELS[task.status]}</span>
        )}
        <p className="ws-task__title">{task.title}</p>
        {task.priority !== 'NORMAL' && <span className="ws-priority" data-priority={task.priority}>{PRIORITY_LABELS[task.priority]}</span>}
        <span className="ws-muted">
          {task.dueDate ? `Due ${shortDate(task.dueDate)}` : ''}
          {task.assignee ? `${task.dueDate ? ' · ' : ''}${mine ? 'You' : task.assignee.displayName}` : ''}
        </span>
        <span className="ws-row">
          {manage && <button type="button" className="link-button" onClick={() => setMode('edit')}>Edit</button>}
          {!task.parentId && (manage || (mine && can('tasks:work-assigned'))) && (
            <button type="button" className="link-button" onClick={() => setMode('subtask')}>Add subtask</button>
          )}
          {manage && <button type="button" className="link-button" onClick={() => void remove()}>Remove</button>}
        </span>
      </div>
      {task.notes && <p className="ws-idea__note">{task.notes}</p>}
      {mode === 'subtask' && <TaskForm parentId={task.id} assignees={assignees} onDone={() => setMode(null)} />}
      {subtasks.length > 0 && (
        <ul className="ws-tasks" aria-label={`Subtasks of ${task.title}`}>
          {subtasks.map((s) => <TaskRow key={s.id} task={s} subtasks={[]} assignees={assignees} />)}
        </ul>
      )}
    </li>
  );
}

function SuggestedTasks({ suggestions }: { suggestions: readonly TaskSuggestion[] }) {
  const { workspace, can, save } = useWorkspace();
  const [picked, setPicked] = useState<string[]>([]);
  if (!can('tasks:manage') || suggestions.length === 0) return null;
  return (
    <details className="ws-card ws-more">
      <summary>Ideas for tasks ({suggestions.length})</summary>
      <form
        className="ws-form"
        onSubmit={async (e) => {
          e.preventDefault();
          if (picked.length === 0) return;
          const r = await save(() => workspaceApi.addSuggestedTasks(workspace.id, picked), { toast: `Added ${picked.length} task${picked.length === 1 ? '' : 's'}` });
          if (r) setPicked([]);
        }}
      >
        <p className="ws-muted">Common steps for this kind of event. Add only the ones you want{workspace.startDate ? '; due dates count back from your event date' : ''}.</p>
        <ul className="ws-list">
          {suggestions.map((s) => (
            <li key={s.key}>
              <label className="checkbox">
                <input type="checkbox" checked={picked.includes(s.key)} onChange={(e) => setPicked((p) => (e.target.checked ? [...p, s.key] : p.filter((k) => k !== s.key)))} />
                <span>{s.title}{s.dueDate ? <span className="ws-muted"> · by {shortDate(s.dueDate)}</span> : null}</span>
              </label>
            </li>
          ))}
        </ul>
        <div className="ws-form__actions"><button type="submit" className="button button--secondary button--small" disabled={picked.length === 0}>Add selected</button></div>
      </form>
    </details>
  );
}

export function TaskBoard({ tasks, suggestions, assignees }: { tasks: readonly Task[]; suggestions: readonly TaskSuggestion[]; assignees: readonly Person[] }) {
  const { userId, can } = useWorkspace();
  const [filter, setFilter] = useState<Filter>('open');
  const [adding, setAdding] = useState(false);
  const top = tasks.filter((t) => !t.parentId);
  const subtasksOf = (id: string) => tasks.filter((t) => t.parentId === id);
  const open = (t: Task) => t.status === 'TODO' || t.status === 'IN_PROGRESS';
  const shown = top.filter((t) => {
    const subs = subtasksOf(t.id);
    if (filter === 'open') return open(t) || subs.some(open);
    if (filter === 'done') return !open(t);
    if (filter === 'mine') return t.assignee?.id === userId || subs.some((s) => s.assignee?.id === userId);
    return true;
  });
  const canAdd = can('tasks:manage') || can('suggestions:create');

  return (
    <div className="ws-stack">
      <div className="ws-row ws-row--between">
        <div className="ws-row" role="group" aria-label="Show">
          {(['open', 'mine', 'done', 'all'] as const).map((f) => (
            <button key={f} type="button" className="chip" aria-pressed={filter === f} onClick={() => setFilter(f)}>
              {{ open: 'Open', mine: 'Mine', done: 'Done & not needed', all: 'All' }[f]}
            </button>
          ))}
        </div>
        {canAdd && !adding && (
          <button type="button" className="button button--primary button--small" onClick={() => setAdding(true)}>{can('tasks:manage') ? 'Add a task' : 'Suggest a task'}</button>
        )}
      </div>
      {adding && <TaskForm assignees={assignees} onDone={() => setAdding(false)} />}
      <SuggestedTasks suggestions={suggestions} />
      {tasks.length === 0 ? (
        <div className="ws-empty">
          <h3>No tasks — and that’s fine</h3>
          <p>Add a task when something needs doing, or pick from the ideas above. You can assign tasks to people helping you.</p>
        </div>
      ) : shown.length === 0 ? (
        <p className="ws-muted">Nothing here.</p>
      ) : (
        <ul className="ws-tasks">
          {shown.map((t) => <TaskRow key={t.id} task={t} subtasks={subtasksOf(t.id)} assignees={assignees} />)}
        </ul>
      )}
    </div>
  );
}
