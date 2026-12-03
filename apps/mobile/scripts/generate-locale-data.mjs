/**
 * Genera src/lib/localeData.generated.ts con las zonas horarias IANA canónicas
 * (tzdb zone.tab) y las monedas ISO 4217 vigentes, con nombres en español.
 *
 * Uso (desde apps/mobile): node scripts/generate-locale-data.mjs
 * Requiere red para descargar zone.tab y un Node con ICU completo.
 */
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ZONE_TAB_URL = 'https://raw.githubusercontent.com/eggert/tz/main/zone.tab';
const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'lib', 'localeData.generated.ts');

const PRIORITY_ZONES = [
  'America/Argentina/Buenos_Aires',
  'America/Mexico_City',
  'America/Bogota',
  'America/Santiago',
  'America/Lima',
  'America/Montevideo',
  'America/Sao_Paulo',
  'America/Caracas',
  'America/La_Paz',
  'America/Asuncion',
  'America/Guayaquil',
  'America/Guatemala',
  'America/El_Salvador',
  'America/Tegucigalpa',
  'America/Managua',
  'America/Costa_Rica',
  'America/Panama',
  'America/Santo_Domingo',
  'America/Havana',
  'America/Puerto_Rico',
  'America/New_York',
  'Europe/Madrid',
];

const PRIORITY_CURRENCIES = [
  'ARS', 'MXN', 'COP', 'CLP', 'PEN', 'UYU', 'BRL', 'USD', 'EUR', 'BOB', 'PYG', 'VES',
  'GTQ', 'DOP', 'CRC', 'HNL', 'NIO', 'PAB', 'CUP',
];

const ACTIVE_CURRENCIES = `AED AFN ALL AMD ANG AOA ARS AUD AWG AZN BAM BBD BDT BGN BHD BIF BMD BND BOB BRL BSD BTN BWP BYN BZD
CAD CDF CHF CLP CNY COP CRC CUP CVE CZK DJF DKK DOP DZD EGP ERN ETB EUR FJD FKP GBP GEL GHS GIP GMD GNF GTQ GYD HKD HNL HTG HUF
IDR ILS INR IQD IRR ISK JMD JOD JPY KES KGS KHR KMF KPW KRW KWD KYD KZT LAK LBP LKR LRD LSL LYD MAD MDL MGA MKD MMK MNT MOP MRU
MUR MVR MWK MXN MYR MZN NAD NGN NIO NOK NPR NZD OMR PAB PEN PGK PHP PKR PLN PYG QAR RON RSD RUB RWF SAR SBD SCR SDG SEK SGD SHP
SLE SOS SRD SSP STN SVC SYP SZL THB TJS TMT TND TOP TRY TTD TWD TZS UAH UGX USD UYU UZS VES VND VUV WST XAF XCD XOF XPF YER ZAR
ZMW ZWL`.split(/\s+/);

const regionNames = new Intl.DisplayNames(['es'], { type: 'region' });
const currencyNames = new Intl.DisplayNames(['es'], { type: 'currency' });
const collator = new Intl.Collator('es');
const capitalize = (s) => s.charAt(0).toUpperCase() + s.slice(1);

const res = await fetch(ZONE_TAB_URL);
if (!res.ok) throw new Error(`No se pudo descargar zone.tab: ${res.status}`);
const zoneTab = await res.text();

const zones = zoneTab
  .split('\n')
  .filter((line) => line.trim() && !line.startsWith('#'))
  .map((line) => {
    const [country, , id] = line.split('\t');
    const city = id.split('/').pop().replace(/_/g, ' ');
    return { id, country: regionNames.of(country), city };
  });

const priorityIndex = (id) => {
  const i = PRIORITY_ZONES.indexOf(id);
  return i === -1 ? Number.MAX_SAFE_INTEGER : i;
};
zones.sort(
  (a, b) =>
    priorityIndex(a.id) - priorityIndex(b.id) ||
    collator.compare(a.country, b.country) ||
    collator.compare(a.city, b.city),
);

const currencies = ACTIVE_CURRENCIES.map((code) => ({
  code,
  name: capitalize(currencyNames.of(code)),
}));
const currencyPriority = (code) => {
  const i = PRIORITY_CURRENCIES.indexOf(code);
  return i === -1 ? Number.MAX_SAFE_INTEGER : i;
};
currencies.sort(
  (a, b) => currencyPriority(a.code) - currencyPriority(b.code) || collator.compare(a.name, b.name),
);

const body = `/* AUTO-GENERADO por scripts/generate-locale-data.mjs. No editar a mano. */

export const TIMEZONE_ENTRIES: ReadonlyArray<readonly [id: string, country: string, city: string]> = ${JSON.stringify(
  zones.map((z) => [z.id, z.country, z.city]),
)};

export const CURRENCY_ENTRIES: ReadonlyArray<readonly [code: string, name: string]> = ${JSON.stringify(
  currencies.map((c) => [c.code, c.name]),
)};
`;

writeFileSync(OUT, body, 'utf8');
console.log(`Zonas: ${zones.length}, monedas: ${currencies.length} -> ${OUT}`);
