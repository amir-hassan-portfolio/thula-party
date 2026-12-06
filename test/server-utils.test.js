'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { cleanName, sanitizeChatMessage, isValidMoveMessage } = require('../server-utils');

test('player names are trimmed, safe, and limited to 12 characters', () => {
  assert.equal(cleanName('  Amir Hassan!  '), 'Amir Hassan');
  assert.equal(cleanName('A'.repeat(30)), 'A'.repeat(12));
  assert.equal(cleanName('!!!'), 'Player');
});
test('chat messages remove control characters and stop at 240 characters', () => {
  assert.equal(sanitizeChatMessage(' hello\u0000\nworld '), 'hello  world');
  assert.equal(sanitizeChatMessage('x'.repeat(300)).length, 240);
  assert.equal(sanitizeChatMessage('   '), '');
});
test('game relay accepts only the active seed and valid card/draw identifiers', () => {
  assert.equal(isValidMoveMessage({ event: 'mv', data: { g: 123, n: 4, c: '0-14' } }, 123), true);
  assert.equal(isValidMoveMessage({ event: 'mv', data: { g: 123, n: 5, c: 'D12' } }, 123), true);
  assert.equal(isValidMoveMessage({ event: 'mv', data: { g: 124, n: 4, c: '0-14' } }, 123), false);
  assert.equal(isValidMoveMessage({ event: 'mv', data: { g: 123, n: -1, c: '0-14' } }, 123), false);
  assert.equal(isValidMoveMessage({ event: 'mv', data: { g: 123, n: 4, c: '<script>' } }, 123), false);
  assert.equal(isValidMoveMessage({ event: 'other', data: { g: 123, n: 4, c: '0-14' } }, 123), false);
});
