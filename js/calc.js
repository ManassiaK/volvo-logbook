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

/** A copy of the records in date order, oldest first. Ties go by odometer. */
export function sortByDate(records) {
  return [...records].sort(
    (a, b) => Date.parse(a.date) - Date.parse(b.date) || a.odometer - b.odometer
  );
}

/** The most recent record that has an odometer value, or null. */
export function lastReading(records) {
  const sorted = sortByDate(records.filter((r) => Number.isFinite(r.odometer)));
  return sorted.length ? sorted[sorted.length - 1] : null;
}

/**
 * MPG by the full-tank method.
 *
 * The idea: when you fill to the brim twice, the fuel you put in the second
 * time (plus any top-ups in between) is exactly what the car burned over the
 * miles between the two. So a "segment" runs from one full fill-up to the
 * next full fill-up.
 *
 * Returns one entry per segment:
 *   { startId, endId, endDate, miles, gallons, cost, valid, mpg }
 *
 * A segment is not valid (mpg is null) when a fill-up inside it is marked
 * "missed a fill-up before this one", because then some fuel went in that we
 * never recorded and the sum would be wrong. It is simply left out; nothing
 * else is affected and the next segment starts clean.
 */
export function mpgSegments(fillups) {
  const segments = [];
  let start = null;   // the full fill-up that opened the current segment
  let gallons = 0;    // fuel added since `start`
  let cost = 0;       // money spent since `start`
  let missed = false; // did we lose track of a fill-up since `start`?

  for (const f of sortByDate(fillups)) {
    if (start) {
      gallons += f.gallons;
      cost += f.totalCost;
      if (f.missedPrevious) missed = true;
    }
    if (f.isPartial) continue; // a partial fill never opens or closes a segment

    if (start) {
      const miles = f.odometer - start.odometer;
      // miles > 0 also catches a mistyped odometer that goes backwards.
      const valid = !missed && miles > 0 && gallons > 0;
      segments.push({
        startId: start.id,
        endId: f.id,
        endDate: f.date,
        miles,
        gallons,
        cost,
        valid,
        mpg: valid ? miles / gallons : null,
      });
    }
    start = f;
    gallons = 0;
    cost = 0;
    missed = false;
  }
  return segments;
}

/**
 * MPG to show beside each fill-up: a Map from fill-up id to the MPG of the
 * segment that fill-up completed. Fill-ups with no honest MPG are absent.
 */
export function mpgByFillup(fillups) {
  const map = new Map();
  for (const s of mpgSegments(fillups)) {
    if (s.valid) map.set(s.endId, s.mpg);
  }
  return map;
}

/**
 * Average MPG over the valid segments: total miles ÷ total gallons.
 * (Averaging the MPG figures themselves would give short trips too much say.)
 */
export function averageMpg(segments) {
  let miles = 0;
  let gallons = 0;
  for (const s of segments) {
    if (!s.valid) continue;
    miles += s.miles;
    gallons += s.gallons;
  }
  return gallons > 0 ? miles / gallons : null;
}
