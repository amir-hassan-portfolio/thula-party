'use strict';

function cleanName(value) {
  return String(value || 'Player')
    .trim()
    .replace(/[^\p{L}\p{N} _-]/gu, '')
    .slice(0, 12) || 'Player';
}

function sanitizeChatMessage(value) {
  return String(value || '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .trim()
    .slice(0, 240);
}

function isValidMoveMessage(message, expectedSeed) {
  if (!message || message.event !== 'mv' || !message.data) return false;
  const data = message.data;
  if (!Number.isSafeInteger(data.g) || data.g !== expectedSeed) return false;
  if (!Number.isSafeInteger(data.n) || data.n < 0 || data.n > 100000) return false;
  if (typeof data.c !== 'string' || data.c.length > 8) return false;
  return /^(?:[0-3]-(?:[2-9]|1[0-4])|D\d{1,2})$/.test(data.c);
}

module.exports = { cleanName, sanitizeChatMessage, isValidMoveMessage };
