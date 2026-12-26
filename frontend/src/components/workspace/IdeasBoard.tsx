'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ATTACHMENT_MIME_TYPES, IDEA_STATUSES, MAX_ATTACHMENT_BYTES, PLAN_CATEGORIES, PLAN_CATEGORY_LABELS, type Idea, type IdeaStatus, type PlanCategory } from '@event-platform/shared';
import { uploadFile, workspaceApi } from '@/lib/workspace-api';
import { fieldText, filesOf } from '@/lib/workspace-format';
import { WsImage } from './PlanBits';
import { useWorkspace } from './WorkspaceContext';
import { inWorkspaceHref, workspaceMarketBase } from '@/lib/market-links';

interface Collection { id: string; name: string; ideaCount: number }

const STATUS_LABELS: Readonly<Record<IdeaStatus, string>> = { UNDECIDED: 'Undecided', CONSIDERING: 'Considering', SELECTED: 'Selected' };
const IMAGE_TYPES = ATTACHMENT_MIME_TYPES.filter((t) => t.startsWith('image/'));

function AddIdea({ collections, collectionId }: { collections: readonly Collection[]; collectionId: string | null }) {
  const { workspace, save } = useWorkspace();
  const [kind, setKind] = useState<'UPLOAD' | 'LINK' | 'NOTE'>('UPLOAD');
  const [error, setError] = useState<string | null>(null);
  const [key, setKey] = useState(0);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const common = {
      title: fieldText(f, 'title'),
      note: fieldText(f, 'note'),
      category: (fieldText(f, 'category') as PlanCategory | null),
      collectionId: fieldText(f, 'collectionId'),
    };
    let run: () => Promise<unknown>;
    if (kind === 'UPLOAD') {
      const file = filesOf(e.currentTarget, 'file')[0];
      if (!file) return setError('Choose a photo.');
      if (!IMAGE_TYPES.includes(file.type as (typeof IMAGE_TYPES)[number])) return setError('Use a JPEG, PNG or WebP photo.');
      if (file.size > MAX_ATTACHMENT_BYTES) return setError('Photos can be up to 5 MB.');
      run = async () => {
        const uploaded = await uploadFile(workspace.id, file);
        return workspaceApi.addIdea(workspace.id, { kind: 'UPLOAD', fileId: uploaded.id, ...common });
      };
    } else if (kind === 'LINK') {
      const linkUrl = fieldText(f, 'linkUrl');
      if (!linkUrl || !linkUrl.startsWith('https://')) return setError('Paste a link starting with https://');
      run = () => workspaceApi.addIdea(workspace.id, { kind: 'LINK', linkUrl, ...common });
    } else {
      const note = fieldText(f, 'note');
      if (!note) return setError('Write the note.');
      run = () => workspaceApi.addIdea(workspace.id, { kind: 'NOTE', ...common, note });
    }
    setError(null);
    const r = await save(run, { toast: 'Idea saved' });
    if (r) setKey((k) => k + 1);
  }

  return (
    <details className="ws-card ws-more">
      <summary>Add an idea</summary>
      <div className="ws-row" role="group" aria-label="Kind of idea">
        {(['UPLOAD', 'LINK', 'NOTE'] as const).map((k) => (
          <button key={k} type="button" className="chip" aria-pressed={kind === k} onClick={() => setKind(k)}>{{ UPLOAD: 'Photo', LINK: 'Link', NOTE: 'Note' }[k]}</button>
        ))}
      </div>
      <form key={`${kind}-${key}`} className="ws-form" onSubmit={onSubmit} aria-label="Add an idea" noValidate>
        <div className="ws-form__grid">
          {kind === 'UPLOAD' && <div className="field"><label htmlFor="idea-file">Photo <span className="ws-muted">(JPEG, PNG or WebP, up to 5 MB)</span></label><input id="idea-file" name="file" type="file" accept={IMAGE_TYPES.join(',')} required /></div>}
          {kind === 'LINK' && <div className="field"><label htmlFor="idea-link">Link</label><input id="idea-link" name="linkUrl" type="url" placeholder="https://" required /></div>}
          <div className="field"><label htmlFor="idea-title">Title <span className="ws-muted">(optional)</span></label><input id="idea-title" name="title" maxLength={140} /></div>
          <div className="field">
            <label htmlFor="idea-cat">Category <span className="ws-muted">(optional)</span></label>
            <select id="idea-cat" name="category" defaultValue="">
              <option value="">Any</option>
              {PLAN_CATEGORIES.map((c) => <option key={c} value={c}>{PLAN_CATEGORY_LABELS[c]}</option>)}
            </select>
          </div>
          {collections.length > 0 && (
            <div className="field">
              <label htmlFor="idea-col">Collection</label>
              <select id="idea-col" name="collectionId" defaultValue={collectionId ?? ''}>
                <option value="">None</option>
                {collections.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
          )}
        </div>
        <div className="field"><label htmlFor="idea-note">{kind === 'NOTE' ? 'Note' : 'Note (optional)'}</label><textarea id="idea-note" name="note" maxLength={2000} required={kind === 'NOTE'} /></div>
        {error && <p className="field-error" role="alert">{error}</p>}
        <div className="ws-form__actions"><button type="submit" className="button button--primary button--small">Save idea</button></div>
      </form>
    </details>
  );
}

function IdeaCard({ idea, collections }: { idea: Idea; collections: readonly Collection[] }) {
  const { workspace, userId, can, save } = useWorkspace();
  const editable = can('ideas:manage-any') || (can('ideas:create') && idea.author?.id === userId);
  const update = (body: { status?: IdeaStatus; collectionId?: string | null }) =>
    void save(() => workspaceApi.updateIdea(workspace.id, idea.id, { ...body, version: idea.version }));

  return (
    <li className="ws-idea" data-kind={idea.kind} data-status={idea.status}>
      {idea.imageUrl && <WsImage url={idea.imageUrl} alt={idea.title ?? 'Inspiration photo'} sizes="(max-width: 700px) 100vw, 360px" />}
      <div className="ws-idea__body">
        {idea.title && <p className="ws-idea__title">{idea.title}</p>}
        {idea.note && <p className="ws-idea__note">{idea.note}</p>}
        {idea.linkUrl && <a href={idea.linkUrl} target="_blank" rel="noopener noreferrer nofollow" className="link-button">{new URL(idea.linkUrl).hostname}</a>}
        {idea.sourceHref && <Link prefetch={false} href={inWorkspaceHref(idea.sourceHref, workspaceMarketBase(workspace.id))} className="link-button">See the listing</Link>}
        <p className="ws-muted">
          {idea.category ? `${PLAN_CATEGORY_LABELS[idea.category]} · ` : ''}{idea.author ? `from ${idea.author.id === userId ? 'you' : idea.author.displayName}` : ''}
        </p>
        {editable ? (
          <div className="ws-row">
            <label className="visually-hidden" htmlFor={`is-${idea.id}`}>Status</label>
            <select id={`is-${idea.id}`} className="ws-task__status" value={idea.status} onChange={(e) => update({ status: e.target.value as IdeaStatus })}>
              {IDEA_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}
            </select>
            {collections.length > 0 && (
              <>
                <label className="visually-hidden" htmlFor={`ic-${idea.id}`}>Collection</label>
                <select id={`ic-${idea.id}`} className="ws-task__status" value={idea.collectionId ?? ''} onChange={(e) => update({ collectionId: e.target.value || null })}>
                  <option value="">No collection</option>
                  {collections.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </>
            )}
            <button
              type="button"
              className="link-button"
              onClick={() => {
                if (window.confirm('Remove this idea?')) void save(async () => { await workspaceApi.removeIdea(workspace.id, idea.id); return true; }, { toast: 'Idea removed' });
              }}
            >
              Remove
            </button>
          </div>
        ) : (
          <span className="status-pill status-pill--neutral">{STATUS_LABELS[idea.status]}</span>
        )}
      </div>
    </li>
  );
}

export function IdeasBoard({ ideas, collections }: { ideas: readonly Idea[]; collections: readonly Collection[] }) {
  const { workspace, can, save } = useWorkspace();
  const [collection, setCollection] = useState<string | null>(null);
  const [status, setStatus] = useState<IdeaStatus | null>(null);
  const shown = ideas.filter((i) => (collection === null || i.collectionId === collection) && (status === null || i.status === status));

  return (
    <div className="ws-stack">
      <div className="ws-row ws-row--between">
        <div className="ws-row" role="group" aria-label="Collections">
          <button type="button" className="chip" aria-pressed={collection === null} onClick={() => setCollection(null)}>All ideas</button>
          {collections.map((c) => (
            <button key={c.id} type="button" className="chip" aria-pressed={collection === c.id} onClick={() => setCollection(c.id)}>{c.name} <span className="ws-muted">{c.ideaCount}</span></button>
          ))}
        </div>
        <div className="ws-row" role="group" aria-label="Status">
          {IDEA_STATUSES.map((s) => (
            <button key={s} type="button" className="chip" aria-pressed={status === s} onClick={() => setStatus(status === s ? null : s)}>{STATUS_LABELS[s]}</button>
          ))}
        </div>
      </div>
      {can('ideas:create') && (
        <div className="ws-stack">
          <AddIdea collections={collections} collectionId={collection} />
          <form
            className="ws-row"
            aria-label="New collection"
            onSubmit={async (e) => {
              e.preventDefault();
              const form = e.currentTarget;
              const name = fieldText(new FormData(form), 'name');
              if (name && (await save(() => workspaceApi.addCollection(workspace.id, name), { toast: `Collection “${name}” created` }))) form.reset();
            }}
          >
            <label className="visually-hidden" htmlFor="col-name">New collection name</label>
            <input id="col-name" name="name" maxLength={80} placeholder="New collection, e.g. Table settings" className="ws-task__status" />
            <button type="submit" className="button button--ghost button--small">Create collection</button>
          </form>
        </div>
      )}
      {ideas.length === 0 ? (
        <div className="ws-empty">
          <h3>Start your moodboard</h3>
          <p>Save photos from venue and vendor pages with “Save photo to ideas”, upload your own, or jot down a note.</p>
        </div>
      ) : shown.length === 0 ? (
        <p className="ws-muted">No ideas match.</p>
      ) : (
        <ul className="ws-mood">{shown.map((i) => <IdeaCard key={i.id} idea={i} collections={collections} />)}</ul>
      )}
    </div>
  );
}
