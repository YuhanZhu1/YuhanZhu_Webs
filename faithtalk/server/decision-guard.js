'use strict';
const net = require('node:net');
const { pages, backend, loopback } = require('./decision/endpoint');

function isLocal(req) {
  return ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress);
}

// Do not turn on trust proxy globally. Private traffic and X-Forwarded-For
// are not reliable user identities. Opt in only after checking Render ingress.
function clientAddress(req, trustEdge) {
  const peer = req.socket.remoteAddress;
  const edge = req.headers['cf-connecting-ip'];
  if (trustEdge && !isLocal(req) && req.headers.host === new URL(backend).host &&
      req.headers['cf-ray'] && typeof edge === 'string' && !edge.includes('%') && net.isIP(edge)) {
    return edge;
  }
  return peer || 'unknown';
}

function originGuard(req, res, next) {
  res.set('Cache-Control', 'no-store').vary('Origin');
  const origin = req.headers.origin;
  const local = process.env.RENDER !== 'true' && isLocal(req) && loopback(origin) && origin === 'http://' + req.headers.host;
  if (!pages.includes(origin) && !local) return res.status(403).json({ error: 'Origin denied.' });
  res.set({
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'POST',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Expose-Headers': 'Retry-After'
  });
  if (req.method === 'OPTIONS') {
    const method = req.headers['access-control-request-method'];
    const headers = req.headers['access-control-request-headers'] || '';
    if (method !== 'POST' || (headers && headers.toLowerCase() !== 'content-type')) return res.sendStatus(403);
    return res.sendStatus(204);
  }
  if (req.method !== 'POST') return res.set('Allow', 'POST, OPTIONS').sendStatus(405);
  if (!req.is('application/json')) return res.status(415).json({ error: 'JSON required.' });
  next();
}

// Fixed-window process limits. Successful reservations include failed model calls.
// The global windows also bound the size of the address map and limit IP rotation.
function createBudget() {
  const addresses = new Map();
  let minuteEnd = 0, dayEnd = 0, minute = 0, day = 0, active = 0;
  return {
    reserve(address, now = Date.now()) {
      if (now >= minuteEnd) {
        addresses.clear();
        minuteEnd = now + 60000;
        minute = 0;
      }
      if (now >= dayEnd) {
        dayEnd = now + 86400000;
        day = 0;
      }
      const count = addresses.get(address) || 0;
      if (day >= 200) return Math.ceil((dayEnd - now) / 1000);
      if (count >= 15 || minute >= 40) return Math.ceil((minuteEnd - now) / 1000);
      if (active >= 4) return 5;
      addresses.set(address, count + 1);
      minute++;
      day++;
      active++;
      return 0;
    },
    release() { active--; }
  };
}
module.exports = { isLocal, clientAddress, originGuard, createBudget };
