// Canonical (standardized) field model. Each canonical field lists the exact source headers seen in
// the Citilink workbooks first, then accepted synonyms. Matching is exact first, then normalized
// (case/space/punctuation-insensitive). A source header is used for at most one canonical field.
export const CANONICAL_FIELDS = [
  { key: 'awb', label: 'Airway Bill No', type: 'text', required: true, headers: ['airway_bill_no', 'AWB', 'awb_no', 'airway bill', 'AWB Number'] },
  { key: 'booking_date', label: 'Booking Date', type: 'date', headers: ['booking_date', 'Booking Date'] },
  { key: 'flown_date', label: 'Flown Date', type: 'date', required: true, headers: ['flown_date', 'Flight Date', 'flight_date'] },
  { key: 'flight_no', label: 'Flight No', type: 'text', required: true, headers: ['flight_no', 'Flight No', 'flight', 'Flight Number'] },
  { key: 'ac_type', label: 'Aircraft Type', type: 'text', headers: ['ac_type', 'Aircraft Type', 'aircraft'] },
  { key: 'origin', label: 'Leg Origin', type: 'iata', required: true, headers: ['origin', 'Origin', 'ORG'] },
  { key: 'destination', label: 'Leg Destination', type: 'iata', required: true, headers: ['destination', 'Destination', 'DEST', 'DES'] },
  { key: 'agent_name', label: 'Agent Name', type: 'text', headers: ['agent_name', 'Agent', 'Agent Name'] },
  { key: 'agent_code', label: 'Agent Code', type: 'text', headers: ['agent_code', 'Agent Code'] },
  { key: 'agent_type', label: 'Agent Type (AWB stock)', type: 'text', headers: ['agent type', 'agent_type', 'Agent Type'] },
  { key: 'product', label: 'Product', type: 'text', headers: ['product', 'Product'] },
  { key: 'commodity', label: 'Commodity', type: 'text', headers: ['commodity', 'Commodity'] },
  { key: 'pieces', label: 'Pieces', type: 'number', headers: ['pieces', 'Pieces', 'PCS'] },
  { key: 'chargeable_weight', label: 'Chargeable Weight (kg)', type: 'number', required: true, headers: ['chargeable_weight', 'Chargeable Weight', 'CW'] },
  { key: 'actual_gross_weight', label: 'Actual Gross Weight (kg)', type: 'number', headers: ['actual_gross_weight', 'Gross Weight', 'GW'] },
  { key: 'basic_fare_raw', label: 'basic_fare (source field)', type: 'number', headers: ['basic_fare', 'Basic Fare'] },
  { key: 'rate', label: 'Rate', type: 'number', headers: ['rate', 'Rate'] },
  { key: 'discount', label: 'Discount', type: 'number', headers: ['discount', 'Discount'] },
  { key: 'total_revenue', label: 'Total Revenue (IDR)', type: 'number', headers: ['total_revenue', 'Total Revenue', 'Revenue'] },
  { key: 'usd_rate', label: 'USD exchange rate (IDR per USD)', type: 'number', headers: ['USD', 'usd', 'Kurs USD', 'usd_rate'] },
  { key: 'itinerary', label: 'Itinerary (flight_no_transit (1))', type: 'text', headers: ['flight_no_transit (1)', 'itinerary', 'Itinerary'] },
  { key: 'route', label: 'Route (journey O&D)', type: 'text', headers: ['Route', 'route', 'O&D'] },
  { key: 'status_route_src', label: 'Status Route (source)', type: 'text', headers: ['Status Route', 'status_route'] },
  { key: 'promo_code', label: 'Promo Code', type: 'text', headers: ['promo_code', 'Promo Code'] },
  { key: 'status', label: 'Shipment Status', type: 'text', headers: ['status', 'Status'] },
];

// Fields required for a dataset to belong to the flown AWB-leg structure family that the
// analytics engine can merge. Anything else is stored but marked INCOMPATIBLE (never merged).
export const FAMILY_FLOWN_AWB_LEG = ['awb', 'flown_date', 'flight_no', 'origin', 'destination', 'chargeable_weight'];

export const normalizeHeader = (h) => String(h ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

export function autoMap(headers) {
  const used = new Set();
  const mapping = {};
  // pass 1: exact header text
  for (const f of CANONICAL_FIELDS) {
    for (const cand of f.headers) {
      const idx = headers.findIndex((h, i) => !used.has(i) && String(h ?? '').trim() === cand);
      if (idx >= 0) { mapping[f.key] = idx; used.add(idx); break; }
    }
  }
  // pass 2: normalized
  for (const f of CANONICAL_FIELDS) {
    if (mapping[f.key] !== undefined) continue;
    for (const cand of f.headers) {
      const n = normalizeHeader(cand);
      const idx = headers.findIndex((h, i) => !used.has(i) && normalizeHeader(h) === n);
      if (idx >= 0) { mapping[f.key] = idx; used.add(idx); break; }
    }
  }
  return mapping; // canonicalKey -> column index
}

export function structureFamily(mapping) {
  return FAMILY_FLOWN_AWB_LEG.every((k) => mapping[k] !== undefined && mapping[k] !== null) ? 'FLOWN_AWB_LEG' : 'UNSUPPORTED';
}
