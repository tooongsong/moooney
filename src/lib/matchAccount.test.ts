import test from 'node:test';
import assert from 'node:assert/strict';
import { matchAccount } from './matchAccount.ts';

const MINE = ['Chase Freedom 1658', 'Chase Prime 1353', 'Apple Card', 'BOA5800', '招行0199', 'Old Card 1658x', 'Card A 9999', 'Card B 9999'];

test('exact and loosely equal names match', () => {
  assert.equal(matchAccount('apple card', MINE), 'Apple Card');
  assert.equal(matchAccount('APPLE-CARD', MINE), 'Apple Card');
});

test('last four digits match however the label is written', () => {
  assert.equal(matchAccount('Visa ••1353', MINE), 'Chase Prime 1353');
  assert.equal(matchAccount('Freedom Unlimited (...1658)', MINE), null); // two names carry 1658
  assert.equal(matchAccount('ending in 5800', MINE), 'BOA5800');
  assert.equal(matchAccount('招商银行 尾号0199', MINE), '招行0199');
  assert.equal(matchAccount('4147 2000 1234 1353', MINE), 'Chase Prime 1353');
});

test('no match or an ambiguous one gives null', () => {
  assert.equal(matchAccount('Mastercard ••4444', MINE), null);
  assert.equal(matchAccount('Card ••9999', MINE), null);
  assert.equal(matchAccount('', MINE), null);
  assert.equal(matchAccount(null, MINE), null);
});
