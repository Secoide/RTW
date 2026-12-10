const { EventEmitter } = require('node:events');
const eventos = new EventEmitter();

function notificarFluxoMaterial() {
  eventos.emit('alterado');
}

function initMaterialFluxoSocket(wss) {
  let timer;
  const agendar = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      const mensagem = JSON.stringify({ acao: 'materiais_fluxo_alterado' });
      wss.clients.forEach(cliente => {
        if (cliente.readyState === 1) {
          try { cliente.send(mensagem); } catch { /* A próxima consulta sincroniza a tela. */ }
        }
      });
    }, 150);
    timer.unref?.();
  };
  eventos.on('alterado', agendar);
  wss.once('close', () => { clearTimeout(timer); eventos.off('alterado', agendar); });
}

module.exports = { initMaterialFluxoSocket, notificarFluxoMaterial };
