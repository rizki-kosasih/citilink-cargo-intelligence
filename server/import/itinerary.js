// Parses the itinerary string stored in `flight_no_transit (1)`, e.g.
//   "PLW - CGK (GA) - TNJ (QG)"  ->  [ {from:'PLW', to:'CGK', carrier:'GA'}, {from:'CGK', to:'TNJ', carrier:'QG'} ]
// Each "(XX)" is the carrier operating the segment that ENDS at the airport before it.
const SEG = /^([A-Z0-9]{3})\s*\(([A-Z0-9]{2})\)$/;

export function parseItinerary(text) {
  if (!text) return null;
  const parts = String(text).split(' - ').map((p) => p.trim()).filter(Boolean);
  if (parts.length < 2 || !/^[A-Z0-9]{3}$/.test(parts[0])) return null;
  const segments = [];
  let prev = parts[0];
  for (const p of parts.slice(1)) {
    const m = SEG.exec(p);
    if (!m) return null;
    segments.push({ from: prev, to: m[1], carrier: m[2] });
    prev = m[1];
  }
  return segments;
}
