import { render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { workspaceActionsFor, type PlanItem, type Workspace, type WorkspaceRole } from '@event-platform/shared';
import { WorkspaceProvider } from '@/components/workspace/WorkspaceContext';

export const OWNER_ID = '11111111-1111-4111-8111-111111111111';
export const EDITOR_ID = '22222222-2222-4222-8222-222222222222';
export const WS_ID = '33333333-3333-4333-8333-333333333333';
export const NOW = '2027-01-10T10:00:00.000Z';

export function workspaceFixture(role: WorkspaceRole = 'OWNER', overrides: Partial<Workspace> = {}): Workspace {
  return {
    id: WS_ID,
    name: 'Hana & Dawit’s wedding',
    eventType: 'WEDDING',
    customTypeLabel: null,
    locationKind: 'UNDECIDED',
    locationNote: null,
    startDate: '2027-03-20',
    endDate: null,
    guestEstimate: 120,
    budgetMinor: null,
    currency: 'ETB',
    description: null,
    cover: null,
    coverImage: null,
    status: 'ACTIVE',
    role,
    actions: workspaceActionsFor(role),
    owner: { id: OWNER_ID, displayName: 'Olivia Owner' },
    version: 1,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

export function itemFixture(overrides: Partial<PlanItem> = {}): PlanItem {
  return {
    id: '44444444-4444-4444-8444-444444444444',
    category: 'TRANSPORTATION',
    status: 'SAVED',
    source: 'VENDOR_OPTION',
    title: 'Mercedes S-Class',
    subtitle: 'Executive sedan',
    providerName: 'Meridian Chauffeurs',
    image: { url: '/vendors/meridian-chauffeurs/1.jpg', alt: 'A chauffeured car', credit: null },
    href: '/vendors/meridian-chauffeurs/mercedes-s-class',
    vendor: { packageId: null, quantities: { days: 1 }, extras: [] },
    venue: null,
    price: {
      status: 'LISTED',
      currency: 'ETB',
      lines: [
        { kind: 'BASE', label: 'Half day', detail: '4 hours', amountMinor: 1_200_000, },
        { kind: 'EXTRA', label: 'Decorated car', detail: null, amountMinor: 150_000 },
      ],
      totalMinor: 1_350_000,
      pricedAt: NOW,
      note: null,
    },
    listingState: 'AVAILABLE',
    pendingPrice: null,
    notes: null,
    booking: null,
    details: ['4 hours with a chauffeur', 'Seats: 3'],
    location: 'Addis Ababa',
    addedBy: { id: OWNER_ID, displayName: 'Olivia Owner' },
    version: 3,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

export function renderInWorkspace(ui: ReactElement, role: WorkspaceRole = 'OWNER', userId = role === 'OWNER' ? OWNER_ID : EDITOR_ID, overrides: Partial<Workspace> = {}) {
  const workspace = workspaceFixture(role, overrides);
  return render(ui, { wrapper: ({ children }) => <WorkspaceProvider workspace={workspace} userId={userId}>{children}</WorkspaceProvider> });
}

export const ok = (data: unknown, status = 200) => ({ status, body: { data } });
