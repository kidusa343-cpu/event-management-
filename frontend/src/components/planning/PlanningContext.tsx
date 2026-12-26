'use client';

import { createContext, useContext, type ReactNode } from 'react';
import type { PlanningEvent } from '@/lib/planning';

const Ctx = createContext<PlanningEvent | null>(null);

/** The event being planned while browsing the marketplace (null outside My Events → Explore). */
export function PlanningProvider({ plan, children }: { plan: PlanningEvent | null; children: ReactNode }) {
  return <Ctx.Provider value={plan}>{children}</Ctx.Provider>;
}

export const usePlanning = () => useContext(Ctx);
