const { initColaboradoresSocket } = require("./colaboradores.socket");
const initNotifySocket = require("./notify.socket");
const initChatSocket = require("./chat.socket");
const initUsuariosSocket = require("./usuarios.socket");
const { initMaterialFluxoSocket } = require('./material-fluxo.socket');

function initSockets(wss) {  
  initMaterialFluxoSocket(wss);
  initColaboradoresSocket(wss);
  initNotifySocket(wss);
  initChatSocket(wss);
  initUsuariosSocket(wss); // 👈 adiciona usuários online
}

module.exports = initSockets;
