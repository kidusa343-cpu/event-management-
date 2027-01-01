import { describe, expect, it } from 'vitest';
import { addContactsSchema, cleanPhone, readContactCards, samePhone } from '../src/index.js';

const card = (...lines: string[]) => ['BEGIN:VCARD', ...lines, 'END:VCARD'].join('\r\n');

describe('CON-DOM phone numbers from contacts', () => {
  it('CON-DOM-01 keeps a number as people write it and drops what is not one', () => {
    expect(cleanPhone('+251 911-22-33-44')).toBe('+251 911-22-33-44');
    expect(cleanPhone('tel:+251911223344')).toBe('+251911223344');
    expect(cleanPhone('0911.22.33.44')).toBe('0911 22 33 44');
    expect(cleanPhone('+251\u00a0911\u202f223344')).toBe('+251 911 223344');
    expect(cleanPhone('011 551 1234 ext. 5')).toBe('011 551 1234');
    for (const nothing of ['', '*804#', '951', 'no number', '+', '1'.repeat(40)]) expect(cleanPhone(nothing), nothing).toBeNull();
  });

  it('CON-DOM-02 knows one number however it is written', () => {
    for (const same of ['0911223344', '+251911223344', '251 911 22 33 44', '00251911223344', '911-223-344']) expect(samePhone('+251 911 223344', same), same).toBe(true);
    expect(samePhone('+251911223344', '+251911223345')).toBe(false);
    expect(samePhone('5512345', '1115512345')).toBe(false); // too short to be sure it is the same line
    expect(samePhone('551-2345', '5512345')).toBe(true);
  });
});

describe('CON-DOM contact files (.vcf)', () => {
  it('CON-DOM-03 reads names and every usable number, from iPhone, Android and Google files', () => {
    const file = [
      card('VERSION:3.0', 'N:Bekele;Sara;;;', 'FN:Sara Bekele', 'TEL;type=CELL;type=VOICE;type=pref:+251 911 22 33 44', 'item1.TEL:+1 202 555 0100', 'EMAIL:sara@example.com', 'PHOTO;ENCODING=b;TYPE=JPEG:/9j/4AAQ', ' SkZJRg=='),
      card('VERSION:2.1', 'N;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:;=E1=88=98=E1=88=AE=E1=8A=95;;;', 'FN;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:=E1=88=98=E1=88=AE=', '=E1=8A=95', 'TEL;CELL:0922334455'),
      card('VERSION:4.0', 'FN:Smith\\, Ann', 'TEL;VALUE=uri;TYPE="voice,cell":tel:+44-20-7946-0000'),
    ].join('\r\n');
    expect(readContactCards(file)).toEqual([
      { name: 'መሮን', phones: ['0922334455'] },
      { name: 'Sara Bekele', phones: ['+251 911 22 33 44', '+1 202 555 0100'] },
      { name: 'Smith, Ann', phones: ['+44-20-7946-0000'] },
    ].sort((a, b) => a.name.localeCompare(b.name)));
  });

  it('CON-DOM-04 a card without a shown name uses its parts, its company or its number; an empty one is left out', () => {
    const file = [card('N:Tesfaye;Abel;;Dr.;', 'TEL:0911000001'), card('FN:', 'ORG:Bloom Atelier;Flowers', 'TEL:0911000002'), card('TEL:0911000003'), card('NOTE:nothing here')].join('\n');
    expect(readContactCards(file)).toEqual([
      { name: '0911000003', phones: ['0911000003'] },
      { name: 'Abel Tesfaye', phones: ['0911000001'] },
      { name: 'Bloom Atelier', phones: ['0911000002'] },
    ]);
  });

  it('CON-DOM-05 lists the same card once, a number once, and folds long lines', () => {
    const long = card('FN:Almaz', '  Gebremariam', 'TEL:0911000001', 'TEL;WORK:+251911000001');
    expect(readContactCards([long, long].join('\n'))).toEqual([{ name: 'Almaz Gebremariam', phones: ['0911000001'] }]);
  });

  it('CON-DOM-06 anything else is no contacts at all', () => {
    expect(readContactCards('')).toEqual([]);
    expect(readContactCards('name,phone\nSara,0911')).toEqual([]);
    expect(readContactCards('BEGIN:VCARD\nFN:Broken off')).toEqual([]);
  });
});

describe('CON-VAL what may be sent', () => {
  it('CON-VAL-01 only a name, a number and one of the three groups', () => {
    const ok = { contacts: [{ name: ' Sara ', phone: '+251911223344', group: 'Family' }, { name: 'Abel', phone: null, group: 'Other' }] };
    expect(addContactsSchema.parse(ok).contacts[0]!.name).toBe('Sara');
    for (const bad of [
      { contacts: [] },
      { contacts: [{ name: '', phone: null, group: 'Other' }] },
      { contacts: [{ name: 'Sara', phone: 'call me', group: 'Other' }] },
      { contacts: [{ name: 'Sara', phone: null, group: 'Boss' }] },
      { contacts: [{ name: 'Sara', phone: null, group: 'Other', email: 'sara@example.com' }] },
      { contacts: Array.from({ length: 501 }, () => ({ name: 'Sara', phone: null, group: 'Other' })) },
    ]) expect(addContactsSchema.safeParse(bad).success).toBe(false);
  });
});
