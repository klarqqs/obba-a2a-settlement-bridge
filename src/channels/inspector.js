const clients = [];

export function attachStream(req, res) {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();
  clients.push(res);
  req.on('close', () => {
    const index = clients.indexOf(res);
    if (index >= 0) clients.splice(index, 1);
  });
}

export function broadcast(eventData) {
  const payload = `data: ${JSON.stringify(eventData)}\n\n`;
  for (let i = clients.length - 1; i >= 0; i -= 1) {
    try {
      clients[i].write(payload);
    } catch {
      clients.splice(i, 1);
    }
  }
}
