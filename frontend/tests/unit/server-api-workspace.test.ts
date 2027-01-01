import { beforeEach, describe, expect, it, vi } from 'vitest';
import { requestUrl, stubFetch } from '../helpers';
import { NOW, OWNER_ID, WS_ID, itemFixture, workspaceFixture } from '../workspace-fixtures';

let sid: string | undefined = 'opaque-session';
vi.mock('next/headers', () => ({ 
  headers: async () => new Headers(),
  cookies: async () => ({ get: (name: string) => (name === 'sid' && sid ? { name, value: sid } : undefined) }),
}));
const nav = vi.hoisted(() => ({
  notFound: vi.fn(() => { throw new Error('NEXT_NOT_FOUND'); }),
  redirect: vi.fn((to: string) => { throw new Error(`NEXT_REDIRECT ${to}`); }),
}));
vi.mock('next/navigation', () => nav);

const api = await import('@/lib/server-api');
const { loadSection } = await import('@/lib/workspace-server');
const API = `http://127.0.0.1:4000/api/v1/workspaces/${WS_ID}`;
const ok = (data: unknown) => ({ status: 200, body: { data } });
const budget = { selected: [], awaitingCount: 0, unavailableCount: 0, saved: { count: 0, totals: [] }, budget: null };

describe('SSR-WS server-side workspace reads', () => {
  beforeEach(() => {
    sid = 'opaque-session';
  });

  it('SSR-WS-01 reads each section from its own contract-validated endpoint', async () => {
    const fetchMock = stubFetch(
      ok(workspaceFixture()),
      ok({ items: [itemFixture()], budget }),
      ok([]),
      ok([]),
      ok([{ key: 'cake', title: 'Order the cake', daysBefore: 14, dueDate: null }]),
      ok({ ideas: [], collections: [] }),
      ok({ guests: [], summary: { invited: 0, attending: 0, declined: 0, maybe: 0, awaiting: 0, pending: 0, expectedAttendance: 0, total: 0 }, groups: [] }),
      ok({ members: [], invitations: [] }),
      ok([]),
      ok([]),
      ok([{ id: WS_ID, actor: { id: OWNER_ID, displayName: 'Olivia' }, action: 'workspace.created', summary: 'Started planning', createdAt: NOW }]),
      ok([]),
    );
    expect((await api.getWorkspace(WS_ID))?.name).toBe('Hana & Dawit’s wedding');
    expect((await api.getPlan(WS_ID)).items).toHaveLength(1);
    await api.getSchedule(WS_ID);
    await api.getTasks(WS_ID);
    expect(await api.getTaskSuggestions(WS_ID)).toHaveLength(1);
    await api.getIdeas(WS_ID);
    await api.getGuests(WS_ID);
    await api.getPeople(WS_ID);
    await api.getSuggestions(WS_ID);
    await api.getRecords(WS_ID);
    expect(await api.getActivity(WS_ID)).toHaveLength(1);
    await api.getWorkspaceBookings(WS_ID);
    expect(fetchMock.mock.calls.map((_, i) => requestUrl(fetchMock, i).replace(API, ''))).toEqual([
      '', '/items', '/schedule', '/tasks', '/tasks/suggestions', '/ideas', '/guests', '/people', '/suggestions', '/records', '/activity', '/bookings',
    ]);
  });

  it('SSR-WS-02 lists events, invitations and notifications for the signed-in person', async () => {
    const fetchMock = stubFetch(ok([]), ok([]), ok({ notifications: [], unread: 0 }), ok({ INVITATION: true, SUGGESTION: true, COMMENT: true, DECISION: true, TASK_ASSIGNED: true, DEADLINE: true, BOOKING: true, PRICE_CHANGE: false }));
    await api.getWorkspaces('ARCHIVED');
    await api.getMyInvitations();
    await api.getNotifications();
    expect((await api.getNotificationPreferences()).PRICE_CHANGE).toBe(false);
    expect(requestUrl(fetchMock)).toBe('http://127.0.0.1:4000/api/v1/workspaces?status=ARCHIVED');
    expect(requestUrl(fetchMock, 2)).toBe('http://127.0.0.1:4000/api/v1/me/notifications');
  });

  it('SSR-WS-03 an unknown workspace, suggestion or invitation is null — not an error page', async () => {
    stubFetch({ status: 404, body: {} }, { status: 404, body: {} }, { status: 404, body: {} });
    expect(await api.getWorkspace(WS_ID)).toBeNull();
    expect(await api.getSuggestion(WS_ID, WS_ID)).toBeNull();
    expect(await api.getInvitationPreview('token-token-token-token')).toBeNull();
  });

  it('SSR-WS-04 a section of someone else’s workspace is a 404; signed out goes to sign in; other failures propagate', async () => {
    stubFetch({ status: 404, body: {} }, { status: 401, body: {} }, { status: 500, body: {} });
    await expect(loadSection(WS_ID, () => api.getPlan(WS_ID))).rejects.toThrow('NEXT_NOT_FOUND');
    await expect(loadSection(WS_ID, () => api.getPlan(WS_ID))).rejects.toThrow(`NEXT_REDIRECT /login?next=${encodeURIComponent(`/my-events/${WS_ID}`)}`);
    await expect(loadSection(WS_ID, () => api.getPlan(WS_ID))).rejects.toMatchObject({ status: 500 });
  });
});
