import { cleanPhone, samePhone, type PhoneContact } from '@event-platform/shared';

/** The Contact Picker API (Chrome on Android): the phone shows its own list and hands over only what was ticked. */
interface ContactsManager {
  select(properties: ('name' | 'tel')[], options: { multiple: boolean }): Promise<{ name?: string[]; tel?: string[] }[]>;
}

const manager = () => (navigator as Navigator & { contacts?: ContactsManager }).contacts;

export const canOpenContacts = (): boolean => typeof manager()?.select === 'function';

/** Opens the phone's contact list. Empty when nobody was chosen; throws when the phone refuses. */
export async function pickContacts(): Promise<PhoneContact[]> {
  const chosen = await manager()!.select(['name', 'tel'], { multiple: true });
  return chosen.flatMap(({ name = [], tel = [] }) => {
    const phones: string[] = [];
    for (const raw of tel) {
      const phone = cleanPhone(raw);
      if (phone && !phones.some((p) => samePhone(p, phone))) phones.push(phone);
    }
    const shown = (name.find((n) => n.trim()) ?? phones[0] ?? '').replace(/\s+/g, ' ').trim().slice(0, 120);
    return shown ? [{ name: shown, phones }] : [];
  });
}
