// nodemon server.js


// server.js
const http = require('http');
const WebSocket = require('ws');

// importa app (Express configurado com middlewares e rotas)
const app = require('./src/server/app');
const { port } = require('./src/server/config/env'); // importa do env.js
const sessionMiddleware = require('./src/server/config/session');

// cria servidor HTTP
const server = http.createServer(app);

// cria servidor WS (o upgrade só é aceito com sessão válida — ver abaixo)
const wss = new WebSocket.Server({ noServer: true });

// 🔐 Só aceita conexões vindas do próprio site (evita que outra página
// abra o socket usando o cookie do usuário) ou de CORS_ORIGINS.
function origemPermitida(req) {
  const origem = req.headers.origin;
  if (!origem) return true; // clientes fora do navegador não enviam Origin

  let hostOrigem;
  try {
    hostOrigem = new URL(origem).host;
  } catch {
    return false;
  }

  const hostsDoServidor = [req.headers.host, req.headers['x-forwarded-host']]
    .filter(Boolean)
    .flatMap(valor => String(valor).split(',').map(h => h.trim()));
  if (hostsDoServidor.includes(hostOrigem)) return true;

  const permitidas = String(process.env.CORS_ORIGINS || '')
    .split(',')
    .map(o => o.trim())
    .filter(Boolean);
  return permitidas.includes(origem);
}

function recusarUpgrade(socket, status, texto) {
  socket.write(`HTTP/1.1 ${status} ${texto}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
  socket.destroy();
}

// 🔐 Autentica o WebSocket com a mesma sessão (cookie rtw.sid) do Express.
server.on('upgrade', (req, socket, head) => {
  socket.on('error', () => {});

  if (!origemPermitida(req)) {
    return recusarUpgrade(socket, 403, 'Forbidden');
  }

  sessionMiddleware(req, {}, () => {
    const sessao = req.session;
    if (!sessao?.usuarioId) {
      return recusarUpgrade(socket, 401, 'Unauthorized');
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      ws.sessao = {
        id: Number(sessao.usuarioId),
        nome: sessao.usuarioNome || null,
        nivel: Number(sessao.nivel_acesso) || 0
      };
      wss.emit('connection', ws, req);
    });
  });
});

// 🔁 HEARTBEAT TCP (infraestrutura)
function heartbeat() {
  this.isAlive = true;
}

wss.on("connection", function (ws) {
  ws.isAlive = true;
  ws.on("pong", heartbeat);

  // 🔁 Protocolo JSON ping/pong
  ws.on("message", (msg) => {
    let data;
    try {
      data = JSON.parse(msg);
    } catch {
      return;
    }

    if (data.acao === "ping") {
      ws.send(JSON.stringify({ acao: "pong" }));
    }
  });

});


const interval = setInterval(() => {
  wss.clients.forEach((ws) => {
    if (ws.isAlive === false) {
      console.log("❌ Cliente removido por timeout");
      return ws.terminate();
    }

    ws.isAlive = false;
    ws.ping();
  });
}, 30000);

wss.on("close", () => {
  clearInterval(interval);
});



// inicializa sockets 
const initSockets = require('./src/server/sockets');
initSockets(wss);

// sobe servidor
server.listen(port, '0.0.0.0', () => {
  console.log(`🚀 Servidor rodando em http://localhost:${port}`);
  require('./src/server/services/calibracoesAlertas.service').iniciarVerificacao();
});



//nodemon server.js