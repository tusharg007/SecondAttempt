// A specification executable against labelled events, independent of any voice provider.
// Every call represents a new synthetic order. A transport timeout can hide a write.
export const days = { mon: 'Monday 14 Dec', tue: 'Tuesday 15 Dec' };

export function replay(inputs, fault = 'ok') {
  const events = [];
  let state = 'verify', rev = 0, day = '', ref = '', writes = 0;
  const emit = (kind, text) => events.push({ seq: events.length + 1, kind, text, day, rev, ref });
  const close = (next, text) => { state = next; emit('close', text); };
  const accept = () => {
    ref = 'REQ-' + rev;
    emit('receipt', 'Matched courier receipt ' + ref + ' for ' + days[day]);
    emit('claim', 'The courier accepted your request for ' + days[day] + '. Delivery time is not guaranteed.');
    close('accepted', 'End session');
  };
  const submit = () => {
    emit('submit', 'POST /reattempts · revision ' + rev + ' · ' + days[day]);
    if (fault === 'reject') return close('review', '422 · Request rejected. No date confirmed.');
    if (fault === 'throttle') return close('review', '429 · Pause submissions. No date confirmed.');
    if (fault === 'missing') return close('review', '200 · Receipt ID missing. Check status before retrying.');
    if (fault === 'mismatch') return close('review', '200 · Wrong date on receipt. Escalate for reconciliation.');
    if (fault === 'ok') { writes++; return accept(); }
    if (fault === 'ackLost') writes++;
    emit('timeout', 'Response timed out. Do not submit again.');
    emit('lookup', 'GET /reattempts/by-key · revision ' + rev);
    if (fault === 'ackLost') return accept();
    close('pending', 'I can’t verify the request yet. The date is unconfirmed.');
  };
  emit('agent', 'This is an automated delivery assistant. Am I speaking to the intended recipient?');
  for (const [action, text, version] of inputs) {
    if (!['verify', 'choose', 'reading', 'confirm'].includes(state)) break;
    if (action === 'played') {
      if (state === 'reading' && version === rev) {
        state = 'confirm';
        emit('audio', 'Read-back completed · revision ' + rev);
      } else emit('ignored', 'Stale playback event ignored');
      continue;
    }
    emit('buyer', text);
    if (action === 'stop' || action === 'wrong') close('closed', 'End session without changing the order');
    else if (action === 'dispute') close('review', 'Flag for a person to review. End session.');
    else if (state === 'verify') {
      if (action !== 'recipient') close('closed', 'End session without sharing order details');
      else { state = 'choose'; emit('agent', 'We missed you. Would Monday 14 or Tuesday 15 December work?'); }
    } else if (Object.hasOwn(days, action)) {
      day = action;
      rev++;
      state = 'reading';
      emit('agent', 'Shall I request another attempt on ' + days[day] + '?');
    } else if (state === 'confirm' && action === 'agree' && version === rev) {
      emit('consent', 'Explicit approval · revision ' + rev);
      submit();
    } else {
      state = 'choose';
      day = '';
      emit('agent', 'I haven’t submitted anything. Which date should I read back?');
    }
  }
  return { state, day, rev, writes, events };
}
