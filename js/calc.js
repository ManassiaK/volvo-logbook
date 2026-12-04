// calc.js: all the app's maths lives here, as "pure" functions.
//
// Pure means: a function only looks at what is passed in and only returns a
// value. It never reads the database, the clock or the page. That makes each
// one easy to test (see tests/calc.test.js) and easy to trust.
//
// House rule: when there is not enough information for an honest answer,
// return null. The screens show null as a dash, never as a made-up number.

/** Price per gallon from the total paid and the gallons bought. */
export function pricePerGallon(totalCost, gallons) {
  if (!Number.isFinite(totalCost) || !Number.isFinite(gallons)) return null;
  if (totalCost < 0 || gallons <= 0) return null;
  return totalCost / gallons;
}
