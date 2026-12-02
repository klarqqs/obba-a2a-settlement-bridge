export const schema = {
  type: 'function',
  function: {
    name: 'escalate_to_human',
    description: 'Open a support ticket when the user is upset, reports a missing payment, or asks for a human.',
    parameters: {
      type: 'object',
      properties: { reason: { type: 'string' } },
      required: ['reason']
    }
  }
};

export function escalateToHuman(book, args = {}, userId = 'inspector') {
  const ticket = {
    id: `sup_${Date.now()}`,
    userId,
    reason: String(args.reason || 'User asked for help').slice(0, 280),
    at: new Date().toISOString(),
    status: 'open'
  };
  book.tickets.push(ticket);
  return { status: 'OPEN', ticketId: ticket.id };
}
