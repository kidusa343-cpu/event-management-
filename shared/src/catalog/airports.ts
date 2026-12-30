/**
 * Where flights can be searched: a selection of the passenger destinations on Ethiopian Airlines' public
 * network page (read 2026-12-30), with their standard airport codes. The airline's own route data replaces
 * this list when its booking service is connected (ethiopian-airlines.md).
 */

export const AIRLINE = 'Ethiopian Airlines';

export interface Airport {
  readonly code: string;
  readonly city: string;
  readonly country: string;
  readonly timezone: string;
}

const airport = (code: string, city: string, country: string, timezone: string): Airport => ({ code, city, country, timezone });
const ET = ['Ethiopia', 'Africa/Addis_Ababa'] as const;

export const AIRPORTS: readonly Airport[] = [
  airport('ADD', 'Addis Ababa', ...ET),
  airport('AMH', 'Arba Minch', ...ET),
  airport('AXU', 'Axum', ...ET),
  airport('BJR', 'Bahir Dar', ...ET),
  airport('DIR', 'Dire Dawa', ...ET),
  airport('GDQ', 'Gondar', ...ET),
  airport('AWA', 'Hawassa', ...ET),
  airport('JIM', 'Jimma', ...ET),
  airport('LLI', 'Lalibela', ...ET),
  airport('MQX', 'Mekelle', ...ET),
  // Europe
  airport('VIE', 'Vienna', 'Austria', 'Europe/Vienna'),
  airport('BRU', 'Brussels', 'Belgium', 'Europe/Brussels'),
  airport('CPH', 'Copenhagen', 'Denmark', 'Europe/Copenhagen'),
  airport('MRS', 'Marseille', 'France', 'Europe/Paris'),
  airport('CDG', 'Paris', 'France', 'Europe/Paris'),
  airport('FRA', 'Frankfurt', 'Germany', 'Europe/Berlin'),
  airport('MUC', 'Munich', 'Germany', 'Europe/Berlin'),
  airport('ATH', 'Athens', 'Greece', 'Europe/Athens'),
  airport('MXP', 'Milan', 'Italy', 'Europe/Rome'),
  airport('FCO', 'Rome', 'Italy', 'Europe/Rome'),
  airport('AMS', 'Amsterdam', 'Netherlands', 'Europe/Amsterdam'),
  airport('OSL', 'Oslo', 'Norway', 'Europe/Oslo'),
  airport('WAW', 'Warsaw', 'Poland', 'Europe/Warsaw'),
  airport('OPO', 'Porto', 'Portugal', 'Europe/Lisbon'),
  airport('MAD', 'Madrid', 'Spain', 'Europe/Madrid'),
  airport('ARN', 'Stockholm', 'Sweden', 'Europe/Stockholm'),
  airport('GVA', 'Geneva', 'Switzerland', 'Europe/Zurich'),
  airport('ZRH', 'Zurich', 'Switzerland', 'Europe/Zurich'),
  airport('IST', 'Istanbul', 'Turkey', 'Europe/Istanbul'),
  airport('LHR', 'London', 'United Kingdom', 'Europe/London'),
  airport('MAN', 'Manchester', 'United Kingdom', 'Europe/London'),
  // Africa
  airport('CAI', 'Cairo', 'Egypt', 'Africa/Cairo'),
  airport('ACC', 'Accra', 'Ghana', 'Africa/Accra'),
  airport('MBA', 'Mombasa', 'Kenya', 'Africa/Nairobi'),
  airport('NBO', 'Nairobi', 'Kenya', 'Africa/Nairobi'),
  airport('LOS', 'Lagos', 'Nigeria', 'Africa/Lagos'),
  airport('KGL', 'Kigali', 'Rwanda', 'Africa/Kigali'),
  airport('DSS', 'Dakar', 'Senegal', 'Africa/Dakar'),
  airport('SEZ', 'Mahé', 'Seychelles', 'Indian/Mahe'),
  airport('CPT', 'Cape Town', 'South Africa', 'Africa/Johannesburg'),
  airport('JNB', 'Johannesburg', 'South Africa', 'Africa/Johannesburg'),
  airport('DAR', 'Dar es Salaam', 'Tanzania', 'Africa/Dar_es_Salaam'),
  airport('JRO', 'Kilimanjaro', 'Tanzania', 'Africa/Dar_es_Salaam'),
  airport('ZNZ', 'Zanzibar', 'Tanzania', 'Africa/Dar_es_Salaam'),
  airport('EBB', 'Entebbe', 'Uganda', 'Africa/Kampala'),
  // Middle East and Asia
  airport('PEK', 'Beijing', 'China', 'Asia/Shanghai'),
  airport('PVG', 'Shanghai', 'China', 'Asia/Shanghai'),
  airport('BOM', 'Mumbai', 'India', 'Asia/Kolkata'),
  airport('DEL', 'New Delhi', 'India', 'Asia/Kolkata'),
  airport('CGK', 'Jakarta', 'Indonesia', 'Asia/Jakarta'),
  airport('NRT', 'Tokyo', 'Japan', 'Asia/Tokyo'),
  airport('BEY', 'Beirut', 'Lebanon', 'Asia/Beirut'),
  airport('DOH', 'Doha', 'Qatar', 'Asia/Qatar'),
  airport('RUH', 'Riyadh', 'Saudi Arabia', 'Asia/Riyadh'),
  airport('SIN', 'Singapore', 'Singapore', 'Asia/Singapore'),
  airport('BKK', 'Bangkok', 'Thailand', 'Asia/Bangkok'),
  airport('AUH', 'Abu Dhabi', 'United Arab Emirates', 'Asia/Dubai'),
  airport('DXB', 'Dubai', 'United Arab Emirates', 'Asia/Dubai'),
  // Americas
  airport('EZE', 'Buenos Aires', 'Argentina', 'America/Argentina/Buenos_Aires'),
  airport('GRU', 'São Paulo', 'Brazil', 'America/Sao_Paulo'),
  airport('YYZ', 'Toronto', 'Canada', 'America/Toronto'),
  airport('ATL', 'Atlanta', 'United States', 'America/New_York'),
  airport('ORD', 'Chicago', 'United States', 'America/Chicago'),
  airport('EWR', 'Newark', 'United States', 'America/New_York'),
  airport('IAD', 'Washington DC', 'United States', 'America/New_York'),
];

const BY_CODE = new Map(AIRPORTS.map((a) => [a.code, a]));
export const airportByCode = (code: string): Airport | undefined => BY_CODE.get(code);

/** For a grouped list: Ethiopia first, then every other country by name. */
export const FLIGHT_COUNTRIES: readonly string[] = ['Ethiopia', ...[...new Set(AIRPORTS.map((a) => a.country))].filter((c) => c !== 'Ethiopia').sort()];
