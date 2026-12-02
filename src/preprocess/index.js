export function preprocess(message) {
  if (!message || message.type === 'text') {
    return { text: message?.text?.body || message?.text || '' };
  }
  if (message.type === 'audio') {
    return { directReply: 'I got your voice note. Type it out for me and I will take it from there.' };
  }
  if (message.type === 'image') {
    return { directReply: 'I got the photo. Send the account name, bank, and account number as text and I will check the name before anything moves.' };
  }
  return { ignore: true };
}
