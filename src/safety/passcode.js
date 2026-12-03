// The model never receives the passcode. A 4-digit reply while a transfer is pending
// is handled here. Any other mention of the stored passcode is stripped before the model call.
export function gatePasscode(text, { pending, pendingReveal, passcode }) {
  const trimmed = String(text || '').trim();
  const redacted = trimmed.split(passcode).join('[redacted]');
  const revealWaiting = Array.isArray(pendingReveal) && pendingReveal.length > 0;

  if ((pending || revealWaiting) && /^\d{4}$/.test(trimmed)) {
    return {
      kind: 'passcode',
      ok: trimmed === passcode,
      modelText: '[redacted]'
    };
  }

  if (redacted === '[redacted]') {
    return { kind: 'nothing_pending', ok: false, modelText: '[redacted]' };
  }

  return { kind: 'model', ok: false, modelText: redacted };
}
