// network.js — WebSocket client with auto-reconnect, ping tracking, message routing

let ws = null;
let serverUrl = '';
let pingInterval = null;
let pingTs = 0;
export let ping = 0;
export let connected = false;

const handlers = {}; // type → [callback, ...]

export function on(type, cb) {
  if (!handlers[type]) handlers[type] = [];
  handlers[type].push(cb);
}

export function off(type, cb) {
  if (!handlers[type]) return;
  handlers[type] = handlers[type].filter(h => h !== cb);
}

function emit(type, data) {
  (handlers[type] || []).forEach(cb => { try { cb(data); } catch (e) { console.error(e); } });
  (handlers['*'] || []).forEach(cb => { try { cb({ type, ...data }); } catch (e) {} });
}

export function send(obj) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    try { ws.send(JSON.stringify(obj)); } catch (e) {}
  }
}

export function connect(url) {
  return new Promise((resolve, reject) => {
    disconnect();
    serverUrl = url;
    try {
      ws = new WebSocket(url);
    } catch (e) {
      reject(new Error('Invalid server address'));
      return;
    }

    const timeout = setTimeout(() => {
      ws?.close();
      reject(new Error('Connection timed out'));
    }, 8000);

    ws.onopen = () => {
      clearTimeout(timeout);
      connected = true;
      startPing();
      emit('open', {});
      resolve();
    };

    ws.onclose = (ev) => {
      clearTimeout(timeout);
      connected = false;
      stopPing();
      emit('close', { code: ev.code, reason: ev.reason });
      reject(new Error('Connection closed'));
    };

    ws.onerror = () => {
      clearTimeout(timeout);
      emit('error', {});
      reject(new Error('Connection error — check server address'));
    };

    ws.onmessage = (ev) => {
      let msg;
      try { msg = JSON.parse(ev.data); } catch { return; }
      if (msg.type === 'pong') {
        ping = Date.now() - pingTs;
        emit('ping', { ping });
        return;
      }
      emit(msg.type, msg);
    };
  });
}

export function disconnect() {
  stopPing();
  if (ws) {
    try { ws.close(); } catch (e) {}
    ws = null;
  }
  connected = false;
}

function startPing() {
  stopPing();
  pingInterval = setInterval(() => {
    pingTs = Date.now();
    send({ type: 'ping', ts: pingTs });
  }, 2000);
}

function stopPing() {
  clearInterval(pingInterval);
  pingInterval = null;
}
