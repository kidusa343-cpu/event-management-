import { phoneNumberSchema } from '../schemas/workspace.js';

/** Somebody from a phone's contact list, as far as an invitation needs to know. */
export interface PhoneContact {
  name: string;
  phones: string[];
}

/** A number as contact lists write it, ready to be kept; null when it is not a number to reach somebody on. */
export function cleanPhone(raw: string): string | null {
  const text = raw
    .normalize('NFKC') // non-breaking and thin spaces, full-width digits
    .replace(/^\s*tel:/i, '')
    .replace(/[./]/g, ' ')
    .match(/^[\s+0-9()-]*/)![0] // an extension or a remark after the number is left off
    .replace(/\s+/g, ' ')
    .trim();
  return phoneNumberSchema.safeParse(text).success ? text : null;
}

/** Long enough to tell one line from another without its country code or leading zero. */
const SURE_DIGITS = 9;

/** One number for comparing: "0911 22 33 44" and "+251 911 223344" are the same line. */
export function phoneKey(phone: string): string {
  return phone.replace(/\D/g, '').replace(/^0+/, '').slice(-SURE_DIGITS);
}

export const samePhone = (a: string, b: string): boolean => phoneKey(a) === phoneKey(b);

const unescape = (v: string) => v.replace(/\\([\\,;nN])/g, (_, c: string) => (c === 'n' || c === 'N' ? ' ' : c));

function quotedPrintable(value: string): string {
  try {
    return decodeURIComponent(value.replace(/%/g, '%25').replace(/=([0-9A-F]{2})/gi, '%$1'));
  } catch {
    return value; // not the UTF-8 it says it is: shown as it stands, for the planner to correct
  }
}

/** Splits on separators that are not escaped. */
const parts = (value: string) => value.split(/(?<!\\);/).map((p) => unescape(p).trim());

/**
 * Reads the contacts in a contacts file (vCard 2.1, 3.0 and 4.0: what iPhones, Android phones, Google and
 * Outlook export). Names and phone numbers only: everything else in the file is passed over.
 */
export function readContactCards(text: string): PhoneContact[] {
  const lines = text
    .replace(/\r\n?/g, '\n')
    .replace(/\n[ \t]/g, '') // a long line goes on in the next one, which then starts with a space
    .split('\n');
  const contacts = new Map<string, PhoneContact>();
  let card: { shown: string; given: string; company: string; phones: string[] } | null = null;
  for (let i = 0; i < lines.length; i += 1) {
    let line = lines[i]!;
    if (/^BEGIN:VCARD\s*$/i.test(line)) {
      card = { shown: '', given: '', company: '', phones: [] };
      continue;
    }
    if (!card) continue;
    if (/^END:VCARD\s*$/i.test(line)) {
      const name = (card.shown || card.given || card.company || card.phones[0] || '').replace(/\s+/g, ' ').slice(0, 120).trim();
      if (name) contacts.set(`${name}\n${card.phones.join()}`, { name, phones: card.phones });
      card = null;
      continue;
    }
    const head = /^(?:[\w-]+\.)?(FN|N|ORG|TEL)((?:;(?:"[^"]*"|[^":])*)?):/i.exec(line);
    if (!head) continue;
    const quoted = /QUOTED-PRINTABLE/i.test(head[2]!);
    if (quoted) while (line.endsWith('=') && i + 1 < lines.length) line = line.slice(0, -1) + lines[(i += 1)]!;
    const raw = line.slice(head[0].length);
    const value = quoted ? quotedPrintable(raw) : raw;
    switch (head[1]!.toUpperCase()) {
      case 'FN':
        card.shown ||= unescape(value).trim();
        break;
      case 'N': {
        const [family = '', given = '', middle = ''] = parts(value);
        card.given ||= [given, middle, family].filter(Boolean).join(' ');
        break;
      }
      case 'ORG':
        card.company ||= parts(value)[0]!;
        break;
      default: {
        const phone = cleanPhone(value);
        if (phone && !card.phones.some((p) => samePhone(p, phone))) card.phones.push(phone);
      }
    }
  }
  return [...contacts.values()].sort((a, b) => a.name.localeCompare(b.name));
}
