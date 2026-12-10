import { initFluxoGeralMaterial, limparFluxoGeralMaterial } from './bootstrap/fluxo-geral-material-init.js';

const destinoLogin = '/login?retorno=%2Ffluxo-geral';
const root = document.getElementById('fluxoVisualizacao');
let socket, reconexao, encerrado = false, tentativas = 0;

async function obterJSON(url) {
  const resposta = await fetch(url, { credentials: 'include', cache: 'no-store' });
  if (resposta.status === 401) { window.location.replace(destinoLogin); throw new Error('Sua sessão expirou. Entre novamente.'); }
  if (!resposta.ok) throw new Error('Não foi possível verificar seu acesso. Tente atualizar a página.');
  return resposta.json();
}

function conectarAtualizacoes() {
  if (encerrado) return;
  socket = new WebSocket(`${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}`);
  socket.addEventListener('open', () => { tentativas = 0; document.dispatchEvent(new CustomEvent('ws:connected')); });
  socket.addEventListener('message', event => {
    try {
      if (JSON.parse(event.data).acao === 'materiais_fluxo_alterado') document.dispatchEvent(new CustomEvent('materiais:fluxo-alterado'));
    } catch { /* Mensagens de outros módulos não fazem parte desta visualização. */ }
  });
  socket.addEventListener('close', () => {
    if (!encerrado) reconexao = setTimeout(conectarAtualizacoes, Math.min(30000, 1000 * 2 ** Math.min(tentativas++, 5)));
  });
}

async function iniciar() {
  try {
    const sessao = await obterJSON('/api/auth/status');
    const dados = await obterJSON('/api/permissoes/minhas');
    const administrador = Number(sessao.usuario?.id) === 999 || Number(sessao.usuario?.nivel) === 99;
    const chave = 'menu.fluxo_geral_materiais';
    const regra = dados.permissoes?.[chave];
    const saas = sessao.saas;
    if (!administrador && ((regra?.configurado && !regra.visualizar) ||
      (saas?.modo_saas && !saas.acesso_total && !saas.recursos?.includes(chave)))) {
      throw new Error('O Fluxo Geral não está disponível para seu usuário. Consulte o administrador.');
    }
    const resposta = await fetch('/client/pages/fluxo-geral-material.html', { credentials: 'include', cache: 'no-store' });
    if (!resposta.ok) throw new Error('Não foi possível carregar o fluxo geral.');
    root.innerHTML = await resposta.text();
    const icones = { 'fa-expand': '⛶', 'fa-rotate-right': '⟳', 'fa-magnifying-glass': '⌕', 'fa-sliders': '☷', 'fa-xmark': '×' };
    root.querySelectorAll('i[class]').forEach(icone => {
      const chaveIcone = Object.keys(icones).find(classe => icone.classList.contains(classe));
      if (chaveIcone) icone.textContent = icones[chaveIcone];
    });
    const rodape = root.querySelector('.mf-map-footer span');
    if (rodape) rodape.textContent = 'Cada caixa representa uma lista. Clique para consultar; passe o mouse para ver os detalhes.';
    initFluxoGeralMaterial({ somenteVisualizacao: true });
    conectarAtualizacoes();
  } catch (erro) {
    root.replaceChildren();
    const aviso = document.createElement('div');
    aviso.className = 'mf-status-pagina';
    const texto = document.createElement('p');
    texto.textContent = erro.message;
    const atualizar = document.createElement('button');
    atualizar.type = 'button'; atualizar.textContent = 'Atualizar';
    atualizar.addEventListener('click', () => window.location.reload());
    aviso.append(texto, atualizar); root.append(aviso);
  }
}

window.addEventListener('pagehide', () => { encerrado = true; clearTimeout(reconexao); socket?.close(); limparFluxoGeralMaterial(); });
iniciar();
