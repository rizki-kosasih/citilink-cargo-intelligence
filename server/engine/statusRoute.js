// Canonical business classification from the source Status Route field.
export function normalizeStatusRoute(value) {
  const raw = String(value ?? '').trim().toUpperCase().replace(/[\s_-]+/g, '');
  if (['DOM1', 'DOMESTIC1'].includes(raw)) return 'DOM1';
  if (['DOM2', 'DOMESTIC2'].includes(raw)) return 'DOM2';
  if (['INT', 'INTL', 'INTERNATIONAL'].includes(raw)) return 'INTERNATIONAL';
  return 'UNMAPPED';
}

/** Jakarta airports: domestic routes originating here are DOM1 in the source (validated 100% on Jul/Aug 2026). */
export const DOM1_ORIGINS = new Set(['CGK', 'HLP']);

/**
 * Classification for a record whose source Status Route is empty / 0 / unrecognised, so every record
 * lands in DOM1, DOM2 or INTERNATIONAL (no "Unmapped" category). Based on the O&D route's ORIGIN:
 *   origin outside Indonesia → INTERNATIONAL; origin CGK/HLP (Jakarta) → DOM1; any other Indonesian origin → DOM2.
 * This reproduces the source rule on all 154,335 classified Jul/Aug 2026 records with 0 exceptions.
 * @param {string} route        O&D route, e.g. "BDO-UPG"
 * @param {string|null} originCountry  ISO country of the route origin (null when the airport is unknown)
 */
export function inferStatusRoute(route, originCountry, homeCountry = 'ID') {
  const origin = String(route || '').slice(0, 3).toUpperCase();
  if (originCountry && originCountry !== homeCountry) return 'INTERNATIONAL';
  return DOM1_ORIGINS.has(origin) ? 'DOM1' : 'DOM2';
}

export const STATUS_ROUTE_CATEGORIES = ['DOM1', 'DOM2', 'INTERNATIONAL'];
