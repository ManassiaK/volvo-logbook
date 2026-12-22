// Tests for js/insights.js: each sentence appears when it is true and worth
// saying, and stays away when there is too little to go on.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { insights, bestTank, economy, fuelMonth, price, versusUsual, percentVersusUsual } from '../js/insights.js';

const NOW = new Date(2026, 11, 16, 12);
const at = (month, day) => new Date(2026, month - 1, day, 12).toISOString();

/** Full tanks a week apart, ending yesterday, with the MPG figures asked for. */
function tanks(mpgs, extra = () => ({})) {
  let odometer = 1000;
  return [null, ...mpgs].map((mpg, i) => {
    if (mpg) odometer += mpg * 10;
    const date = new Date(+NOW - (1 + (mpgs.length - i) * 7) * 864e5).toISOString();
    return { id: `f${i}`, date, odometer, gallons: 10, totalCost: 30, isPartial: false, missedPrevious: false, ...extra(i) };
  });
}
const buy = (month, day, totalCost, extra = {}) =>
  ({ id: `${month}-${day}`, date: at(month, day), odometer: month * 1000 + day, gallons: 10, totalCost, isPartial: false, missedPrevious: false, ...extra });

test('nothing is said about an empty, new or long-neglected logbook', () => {
  assert.deepEqual(insights([], NOW), []);
  assert.deepEqual(insights(tanks([25, 30]), NOW), []);
  const old = tanks([25, 25, 25, 25, 25, 25, 30]);
  assert.equal(insights(old, NOW)[0].key, 'best');
  assert.equal(insights(old, new Date(+NOW + 59 * 864e5)).length, 1); // the last tank was the day before
  assert.deepEqual(insights(old, new Date(+NOW + 60 * 864e5)), []);
});

test('a drop in MPG compares the last three tanks with those before', () => {
  const said = economy(tanks([25, 25, 25, 25, 25, 23, 23, 23]));
  assert.equal(said.title, 'MPG is down 8%');
  assert.equal(said.good, false);
  assert.match(said.detail, /averaged 23\.0\. The ones before averaged 25\.0\./);
  assert.equal(economy(tanks([25, 25, 25, 25, 25, 28, 28, 28])).title, 'MPG is up 12%');
});

test('a small change in MPG, or too few tanks, is not mentioned', () => {
  assert.equal(economy(tanks([25, 25, 25, 25, 25, 24, 24, 24])), null); // 4%
  assert.equal(economy(tanks([25, 25, 25, 25, 20, 20, 20])), null); // only four before
  assert.equal(economy([]), null);
});

test('a tank spoiled by a missed fill-up does not count towards any of it', () => {
  const list = tanks([25, 25, 25, 25, 25, 40, 25, 25, 25], (i) => ({ missedPrevious: i === 6 }));
  assert.equal(economy(list), null);
  // The 35 would be the best tank yet, if it counted.
  const record = tanks([25, 25, 25, 25, 25, 25, 35]);
  assert.equal(bestTank(record).title, 'Best tank yet');
  assert.equal(bestTank(record).good, true);
  assert.equal(bestTank(tanks([25, 25, 25, 25, 25, 25, 35], (i) => ({ missedPrevious: i === 7 }))), null);
});

test('a fill-up forgotten and never marked does not make a record or a trend', () => {
  const list = tanks([25, 25, 25, 25, 25, 25, 25, 50]);
  assert.equal(bestTank(list), null);
  assert.equal(economy(list), null);
});

test('the percentage agrees with the two averages printed beside it', () => {
  // Averages of 25.64 and 23.96 read as 25.6 and 24.0: 6.25% apart, not 6.55%.
  const said = economy(tanks([25.64, 25.64, 25.64, 25.64, 25.64, 23.96, 23.96, 23.96]));
  assert.match(said.detail, /averaged 24\.0\. The ones before averaged 25\.6\./);
  assert.equal(said.title, 'MPG is down 6%');
});

test('the best tank has to beat at least five others, visibly', () => {
  assert.equal(bestTank(tanks([25, 26, 25, 25, 25, 28])).detail, '28.0 MPG. The best before it was 26.0.');
  assert.equal(bestTank(tanks([25, 26, 25, 25, 28])), null);
  assert.equal(bestTank(tanks([25, 26, 25, 25, 25, 26])), null);
  assert.equal(bestTank([]), null);
});

test('last month is compared with the month before, never with this one', () => {
  const list = [buy(9, 20, 40), buy(10, 5, 40), buy(10, 20, 45), buy(11, 10, 45), buy(12, 2, 500)];
  assert.deepEqual(fuelMonth(list, NOW), {
    key: 'month', good: true, title: '$40 less on fuel', detail: '$45 in November, $85 in October.',
  });
});

test('the difference shown is the difference between the two figures shown', () => {
  // 126.6 - 88.4 is 38.2, but the card says $127 and $88, so it must say $39.
  const said = fuelMonth([buy(9, 20, 40), buy(10, 5, 126.6), buy(11, 10, 88.4), buy(12, 2, 40)], NOW);
  assert.equal(said.title, '$39 less on fuel');
  assert.equal(said.detail, '$88 in November, $127 in October.');
});

test('months that may not be fully logged are not compared', () => {
  const list = [buy(9, 20, 40), buy(10, 5, 85), buy(11, 10, 45), buy(12, 2, 40)];
  assert.ok(fuelMonth(list, NOW));
  assert.equal(fuelMonth(list.slice(1), NOW), null, 'logging began part-way through October');
  assert.equal(fuelMonth(list.slice(0, 3), NOW), null, 'nothing logged since November ended');
  assert.equal(fuelMonth(list.filter((f) => f.id !== '11-10'), NOW), null, 'nothing bought in November');
  for (const id of ['10-5', '11-10', '12-2']) {
    const missed = list.map((f) => (f.id === id ? { ...f, missedPrevious: true } : f));
    assert.equal(fuelMonth(missed, NOW), null, `a fill-up was missed before ${id}`);
  }
  assert.equal(fuelMonth([], NOW), null);
});

test('a small difference between months is not mentioned', () => {
  assert.equal(fuelMonth([buy(9, 20, 40), buy(10, 5, 50), buy(11, 10, 45), buy(12, 2, 40)], NOW), null);
  assert.equal(fuelMonth([buy(9, 20, 40), buy(10, 5, 200), buy(11, 10, 188), buy(12, 2, 40)], NOW), null);
  const more = fuelMonth([buy(9, 20, 40), buy(10, 5, 40), buy(11, 10, 50), buy(12, 2, 40)], NOW); // $10 is enough
  assert.deepEqual([more.title, more.good], ['$10 more on fuel', false]);
});

test('in January, the two months before are last year\'s', () => {
  const list = [buy(10, 20, 40), buy(11, 5, 40), buy(12, 10, 80),
    { ...buy(1, 3, 40), date: new Date(2027, 0, 3).toISOString() }];
  assert.equal(fuelMonth(list, new Date(2027, 0, 10)).detail, '$80 in December, $40 in November.');
});

test('the last price is mentioned only if it is the lowest or highest of several', () => {
  const at30 = [1, 2, 3, 4, 5].map((day) => buy(11, day, 30));
  assert.equal(price([...at30, buy(12, 1, 28)]).title, 'Cheapest gas in 6 fill-ups');
  assert.equal(price([...at30, buy(12, 1, 33)]).title, 'Priciest gas in 6 fill-ups');
  assert.equal(price([...at30, buy(12, 1, 30)]), null);
  // Lower than some and higher than others is neither.
  assert.equal(price([...at30, buy(11, 6, 40), buy(12, 1, 35)]), null);
  assert.equal(price([...at30, buy(11, 6, 20), buy(12, 1, 25)]), null);
  // Gallons and dollars swapped would make a "cheapest" that never was.
  assert.equal(price([...at30, buy(12, 1, 3)]), null);
  assert.equal(price([...at30.slice(1), buy(12, 1, 28)]), null);
  assert.equal(price([]), null);
});

test('two at most, and the most useful come first', () => {
  const list = tanks([25, 25, 25, 25, 25, 28, 28, 30], (i) => ({ totalCost: i === 8 ? 25 : 30 }));
  assert.deepEqual(insights(list, NOW).map((i) => i.key), ['best', 'economy']);
});

// ----- the sentence under the big MPG figure -----

const tank = (mpg, valid = true) => ({ mpg, valid, miles: 300, gallons: 300 / mpg });

test('versusUsual compares the last tank with the ones before it', () => {
  const before = [tank(25), tank(25), tank(25)];
  const says = (mpg) => versusUsual([...before, tank(mpg)]);
  assert.equal(says(25.2), 'About the same as usual');
  assert.equal(says(26), 'A little better than usual');
  assert.equal(says(24), 'A little worse than usual');
  assert.equal(says(27.5), 'Better than usual');
  assert.equal(says(22.5), 'Worse than usual');
  assert.equal(says(30), 'Much better than usual');
  assert.equal(says(20), 'Much worse than usual');
});

test('percentVersusUsual says the same in per cent', () => {
  const says = (mpg) => percentVersusUsual([tank(25), tank(25), tank(25), tank(mpg)]);
  assert.equal(says(25.2), 'About the same as usual');
  assert.equal(says(27.5), '10% better than usual');
  assert.equal(says(22.5), '10% worse than usual');
  assert.equal(percentVersusUsual([tank(25), tank(25), tank(30)]), null);
});

test('versusUsual says nothing until there are three honest tanks before the last', () => {
  assert.equal(versusUsual([]), null);
  assert.equal(versusUsual([tank(25), tank(25), tank(30)]), null);
  assert.equal(versusUsual([tank(25), tank(25), tank(99, false), tank(30)]), null);
});
