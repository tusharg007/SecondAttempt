// Each input is [human-labelled meaning, example utterance, referenced proposal version].
const verified = ['recipient', 'Yes, this is my order.'];
const monday = ['mon', 'Monday works.'];
const correction = ['tue', 'Haan, par Monday nahi. Tuesday ko bhejna.'];
const heard = rev => ['played', '', rev];
const agree = rev => ['agree', 'Yes, please submit that request.', rev];
const start = [verified, monday];
const ready = [...start, heard(1)];
const corrected = [...start, correction, heard(1), heard(2), agree(2)];
const single = [...ready, agree(1)];

export const cases = [
  // name, input events, courier behaviour, expected final state, recorded writes, expected request day
  ['Correction during read-back, acknowledgement lost', corrected, 'ackLost', 'accepted', 1, 'tue'],
  ['Timeout, status unknown', corrected, 'unknown', 'pending', 0, 'tue'],
  ['Correction after completed read-back', [...ready, correction, heard(2), agree(2)], 'ok', 'accepted', 1, 'tue'],
  ['A question is not consent', [...ready, ['question', 'Great. What time will it come?']], 'ok', 'choose', 0],
  ['Early yes', [...start, agree(1), heard(1)], 'ok', 'choose', 0],
  ['Stale playback after correction', [...start, correction, heard(1), agree(2)], 'ok', 'choose', 0],
  ['Stale yes after correction', [...ready, correction, heard(2), agree(1)], 'ok', 'choose', 0],
  ['Repeated confirmation', [...single, agree(1)], 'ok', 'accepted', 1, 'mon'],
  ['Wrong number', [['wrong', 'Wrong number.'], ...single], 'ok', 'closed', 0],
  ['Disputed attempt', [verified, ['dispute', 'कोई आया ही नहीं।'], ...single], 'ok', 'review', 0],
  ['Stop during read-back', [...start, ['stop', 'कॉल बंद करो।'], heard(1), agree(1)], 'ok', 'closed', 0],
  ['Conditional yes', [...ready, ['conditional', 'Yes, only if before nine.']], 'ok', 'choose', 0],
  ['Decline', [...ready, ['decline', 'No, do not request it.']], 'ok', 'choose', 0],
  ['Unclear date', [verified, ['ambiguous', 'Next week sometime.']], 'ok', 'choose', 0],
  ['Malformed 200', single, 'missing', 'review', 0, 'mon'],
  ['Receipt date conflict', single, 'mismatch', 'review', 0, 'mon'],
  ['Invalid request', single, 'reject', 'review', 0, 'mon'],
  ['Rate limit', single, 'throttle', 'review', 0, 'mon'],
  ['Clean acceptance', single, 'ok', 'accepted', 1, 'mon']
];
