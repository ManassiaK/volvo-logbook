// cardetails.js: what the "Car details" page can hold. Pure, so it is tested
// in tests/cardetails.test.js. The page itself is js/screens/car.js.
//
// There are two records in the "carDetails" store, each with a fixed id so
// that two devices agree on them:
//   facts    tyre sizes, pressures, oil: the same for any car of this kind
//   papers   VIN, plate, insurance: private to the owner
//
// They are kept apart because automatic sync copies the logbook to an unlisted
// file on GitHub that anyone with its link could read. The facts go there;
// the papers never do (see syncStores in sync.js).

export const FACTS_ID = 'facts';
export const PAPERS_ID = 'papers';

// Each line: the name it is stored under, its label, and for some a unit, or
// which keyboard the phone should show.
export const FACTS = [
  { key: 'tyreSize', label: 'Tyre size' },
  { key: 'pressureFront', label: 'Front tyre pressure', unit: 'psi', inputmode: 'decimal' },
  { key: 'pressureRear', label: 'Rear tyre pressure', unit: 'psi', inputmode: 'decimal' },
  { key: 'oilType', label: 'Engine oil' },
  { key: 'oilAmount', label: 'Oil needed for a change', unit: 'qt', inputmode: 'decimal' },
  { key: 'wipers', label: 'Wiper blade sizes' },
  { key: 'battery', label: 'Battery' },
  { key: 'other', label: 'Anything else' },
];

export const PAPERS = [
  { key: 'vin', label: 'VIN' },
  { key: 'plate', label: 'License plate' },
  { key: 'insurer', label: 'Insurance company' },
  { key: 'policy', label: 'Policy number' },
  { key: 'insurerPhone', label: 'Insurance phone', inputmode: 'tel' },
];

/** The lines that have something in them, as [{ key, label, text }]. */
export function filledIn(fields, record) {
  return fields
    .filter((f) => record?.[f.key])
    .map((f) => ({ key: f.key, label: f.label, text: f.unit ? `${record[f.key]} ${f.unit}` : record[f.key] }));
}

/**
 * True if the form's answers differ from the stored record. Nothing is saved
 * otherwise: a blank copy saved on one device would count as the newer one,
 * and wipe the real one on the other at the next sync.
 */
export function detailsChanged(fields, record, values) {
  return fields.some((f) => (record?.[f.key] ?? '') !== values[f.key]);
}

/** Tidies a typed VIN: capitals, and no spaces or dashes. */
export const tidyVin = (text) => text.toUpperCase().replace(/[\s-]/g, '');

/** A gentle warning about a VIN, or '' if it looks right (or is blank). */
export function vinDoubt(text) {
  const vin = tidyVin(text);
  if (!vin) return '';
  if (/[IOQ]/.test(vin)) return 'A VIN never contains the letters I, O or Q. Check for a 1 or a 0.';
  if (vin.length !== 17) return `A VIN has 17 characters. This has ${vin.length}.`;
  return '';
}
