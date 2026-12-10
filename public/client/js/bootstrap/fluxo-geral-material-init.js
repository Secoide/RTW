import { SETORES_FLUXO, CONEXOES_FLUXO, normalizarLimites, resumirFluxo, corFluxo, rotaEntreSetores, planejarMovimento, posicaoFilaEsteira, posicaoCaixaBaia, suavizarConexao, tamanhoCaixaLista, corCaixaLista } from '../utils/material/fluxo-geral.js';
import { escapeHtml } from '../utils/material.utils.js';

const CHAVE = 'connectpear_fluxo_geral_limites';
let ativo = null;
const el = id => document.getElementById(id);
const texto = valor => String(valor || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const n = valor => Number(valor || 0).toLocaleString('pt-BR');
const prazoVencido = item => item.alerta?.restante != null && item.alerta.restante < 0;
const corLista = item => item.status === 'orcamento' ? 'var(--mf-route)' : corFluxo(item.alerta.risco);
const desenhos = {
  orcamento: '<rect x="5" y="2" width="14" height="20" rx="2"/><path d="M8 6h8M8 10h1m3 0h1m3 0h1M8 14h1m3 0h1m3 0h1M8 18h1m3 0h1m3 0h1"/>',
  engenharia: '<path d="M4 20L12 3l8 17M7 14h10M12 3V1M12 21v2"/><circle cx="12" cy="7" r="2"/>',
  compras: '<path d="M2 3h3l3 13h11l3-9H6M9 20h.01M18 20h.01"/><circle cx="9" cy="20" r="1"/><circle cx="18" cy="20" r="1"/>',
  estoque: '<path d="M2 10l10-7 10 7v11H2zM7 21V11h10v10M7 15h10M7 18h10"/>',
  finalizado: '<path d="M2 21V3h20v18M6 9l6-3 6 3v9l-6 3-6-3zM6 9l6 3 6-3M12 12v9"/>'
};
const conexoes = CONEXOES_FLUXO;
const iconesMateriais = [
  '<path d="M8 4h8M8 20h8M8 4v16M16 4v16M8 7h8M8 10h8M8 13h8M8 16h8"/><path d="M11 4V2m2 2V2m-2 18v2m2-2v2"/>',
  '<path d="M4 6h13a4 4 0 0 1 0 8H9a3 3 0 0 0 0 6h11M4 9h13a1 1 0 0 1 0 2H9a6 6 0 0 0 0 12"/>',
  '<rect x="4" y="3" width="16" height="18" rx="2"/><circle cx="12" cy="12" r="6"/><path d="M9 10v2m6-2v2m-3 2v2"/>',
  '<path d="M5 2h7v6h7v14M8 2v3h7v14h4M5 2v6h7v14"/>',
  '<rect x="5" y="3" width="14" height="18" rx="1"/><path d="M9 3v4h6V3M9 21v-4h6v4M9 10h6v4H9z"/>',
  '<path d="M3 5h18v14H3zM3 9h18M6 5v4m4-4v4m4-4v4m4-4v4M6 14h2m3 0h2m3 0h2"/>'
];

export function limparFluxoGeralMaterial() {
  if (!ativo) return;
  ativo.eventos.abort();
  ativo.request?.abort();
  clearInterval(ativo.intervalo);
  clearTimeout(ativo.atualizacaoTimer);
  ativo.resize?.disconnect();
  ativo.animacoes?.forEach(animacao => animacao.cancel());
  ativo = null;
}

export function initFluxoGeralMaterial(opcoes = {}) {
  limparFluxoGeralMaterial();
  const root = el('fluxoGeralMaterial');
  if (!root) return;
  let limites;
  try { limites = normalizarLimites(JSON.parse(localStorage.getItem(CHAVE) || '{}')); }
  catch { limites = normalizarLimites(); }
  const estado = { root, somenteVisualizacao: opcoes.somenteVisualizacao === true, listas: [], limites, setor: '', os: '', busca: '', soAlertas: false, painelAberto: false,
    eventos: new AbortController(), carregando: false, listasPorId: new Map(), animacoes: new Set(), movimentos: new Map(), vistas: new Set(), posicoes: new Map() };
  ativo = estado;
  atualizarCampos(estado);
  const options = { signal: estado.eventos.signal };
  root.addEventListener('input', event => {
    if (event.target.id !== 'mfBusca') return;
    estado.busca = texto(event.target.value);
    render(estado);
  }, options);
  root.addEventListener('change', event => {
    if (event.target.id === 'mfOS') estado.os = event.target.value;
    else if (event.target.id === 'mfSomenteAlertas') estado.soAlertas = event.target.checked;
    else if (['mfLimiteAtencao', 'mfLimiteCritico', 'mfCapacidade'].includes(event.target.id)) {
      estado.limites = normalizarLimites({ atencao: el('mfLimiteAtencao').value, critico: el('mfLimiteCritico').value, capacidade: el('mfCapacidade').value });
      atualizarCampos(estado);
      try { localStorage.setItem(CHAVE, JSON.stringify(estado.limites)); } catch { /* Mantém os limites nesta sessão. */ }
    } else return;
    render(estado);
  }, options);
  root.addEventListener('click', event => {
    const setor = event.target.closest('[data-mf-setor]');
    const os = event.target.closest('[data-mf-os]');
    const lista = event.target.closest('[data-mf-lista]');
    if (os) {
      estado.os = os.dataset.mfOs;
      estado.setor = os.dataset.setor;
      estado.painelAberto = true;
      el('mfOS').value = estado.os;
      render(estado);
    } else if (setor) {
      estado.setor = estado.setor === setor.dataset.mfSetor ? '' : setor.dataset.mfSetor;
      estado.painelAberto = true;
      render(estado);
    } else if (lista) abrirLista(estado.listasPorId.get(lista.dataset.mfLista));
    else if (event.target.closest('#mfModoTV')) alternarModoTV(estado);
    else if (event.target.closest('#mfAtualizar')) carregar(estado);
    else if (event.target.closest('#mfLimparSetor')) { estado.setor = ''; estado.painelAberto = false; render(estado); }
    else if (event.target.closest('#mfMostrarListas')) { estado.painelAberto = !estado.painelAberto; render(estado); }
  }, options);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) carregar(estado);
  }, options);
  const sincronizar = () => {
    clearTimeout(estado.atualizacaoTimer);
    estado.atualizacaoTimer = setTimeout(() => {
      if (document.hidden) return;
      if (estado.carregando) estado.atualizacaoPendente = true;
      else carregar(estado);
    }, 200);
  };
  document.addEventListener('materiais:fluxo-alterado', sincronizar, options);
  document.addEventListener('ws:connected', sincronizar, options);
  estado.resize = new ResizeObserver(() => {
    const viewport = el('mfMapa')?.parentElement;
    if (ativo === estado && viewport && estado.dimensaoMapa !== `${viewport.clientWidth}:${viewport.clientHeight}`) posicionarCaixas(estado);
  });
  estado.resize.observe(el('mfMapa').parentElement);
  document.addEventListener('fullscreenchange', () => {
    root.classList.toggle('mf-tv', document.fullscreenElement === root);
    el('mfModoTV').setAttribute('aria-pressed', String(document.fullscreenElement === root));
    if (document.fullscreenElement === root) estado.vistas.clear();
    render(estado);
  }, options);
  document.addEventListener('click', event => {
    const details = root.querySelector('.mf-limits');
    if (details && !details.contains(event.target)) details.open = false;
  }, options);
  estado.intervalo = setInterval(() => { if (!document.hidden) carregar(estado); }, 60000);
  carregar(estado);
}

function atualizarCampos(estado) {
  el('mfLimiteAtencao').value = estado.limites.atencao;
  el('mfLimiteCritico').value = estado.limites.critico;
  el('mfLimiteCritico').min = estado.limites.atencao + 1;
  el('mfCapacidade').value = estado.limites.capacidade;
}

async function alternarModoTV(estado) {
  estado.painelAberto = false;
  render(estado);
  try {
    if (document.fullscreenElement === estado.root) await document.exitFullscreen();
    else await estado.root.requestFullscreen();
  } catch {
    estado.root.classList.toggle('mf-tv');
    el('mfModoTV').setAttribute('aria-pressed', String(estado.root.classList.contains('mf-tv')));
  }
}

async function carregar(estado) {
  if (ativo !== estado || estado.carregando) return;
  estado.carregando = true;
  const button = el('mfAtualizar');
  button.disabled = true;
  estado.root.setAttribute('aria-busy', 'true');
  estado.request = new AbortController();
  const timeout = setTimeout(() => estado.request.abort(), 20000);
  try {
    const res = await fetch('/api/materiais/listas/fluxo-geral', { credentials: 'include', cache: 'no-store', signal: estado.request.signal });
    if (!res.ok) throw Error(res.status === 401 ? 'Sua sessão expirou. Entre novamente no sistema.' : 'Não foi possível atualizar o fluxo. Tente novamente.');
    const dados = await res.json();
    if (ativo !== estado) return;
    if (!Array.isArray(dados.listas)) throw Error('O servidor retornou dados inválidos para o fluxo.');
    const anteriores = estado.listasPorId;
    estado.movimentos = new Map(dados.listas.filter(item => {
      const antes = anteriores.get(String(item.id));
      return antes && (antes.status !== item.status || (item.movimento_id && String(antes.movimento_id) !== String(item.movimento_id)) || (!antes.em_separacao && item.em_separacao));
    }).map(item => [String(item.id), {
      origem: anteriores.get(String(item.id)).status === item.status ? item.status_origem : anteriores.get(String(item.id)).status,
      iniciandoSeparacao: !anteriores.get(String(item.id)).em_separacao && item.em_separacao && anteriores.get(String(item.id)).status === item.status
    }]));
    estado.listas = dados.listas;
    estado.listasPorId = new Map(estado.listas.map(item => [String(item.id), item]));
    const ordens = new Map();
    estado.listas.forEach(item => ordens.set(String(item.id_os), item.cliente || item.os_descricao || ''));
    el('mfOS').innerHTML = '<option value="">Todas as OS</option>' + [...ordens.entries()]
      .sort((a, b) => a[0].localeCompare(b[0], 'pt-BR', { numeric: true }))
      .map(([id, nome]) => `<option value="${escapeHtml(id)}">OS ${escapeHtml(id)} · ${escapeHtml(nome)}</option>`).join('');
    if (estado.os && !ordens.has(estado.os)) estado.os = '';
    el('mfOS').value = estado.os;
    el('mfErro').hidden = true;
    el('mfAtualizado').textContent = `Atualizado às ${new Date(dados.atualizado_em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
    render(estado);
  } catch (erro) {
    if (ativo !== estado) return;
    el('mfErro').textContent = erro.name === 'AbortError' ? 'A atualização demorou mais que o esperado. Tente novamente.' : erro.message;
    el('mfErro').hidden = false;
    if (!estado.listas.length) el('mfResumo').textContent = 'Fluxo indisponível';
  } finally {
    clearTimeout(timeout);
    estado.carregando = false;
    if (ativo === estado) {
      button.disabled = false;
      estado.root.removeAttribute('aria-busy');
      if (estado.atualizacaoPendente) { estado.atualizacaoPendente = false; carregar(estado); }
    }
  }
}

function render(estado) {
  el('mfPainelListas').hidden = !estado.painelAberto;
  el('mfMostrarListas').setAttribute('aria-expanded', String(estado.painelAberto));
  const setores = resumirFluxo(estado.listas, estado.limites);
  const filtrar = item => (!estado.os || String(item.id_os) === estado.os) &&
    (!estado.busca || texto([item.id_os, item.titulo, item.cliente, item.os_descricao, item.responsavel_nome].join(' ')).includes(estado.busca)) &&
    (!estado.soAlertas || ['atencao', 'critico'].includes(item.alerta.nivel));
  const visiveis = setores.flatMap(setor => setor.listas).filter(filtrar);
  const ordens = new Set(visiveis.map(item => String(item.id_os)));
  const criticas = visiveis.filter(item => item.alerta.nivel === 'critico').length;
  el('mfResumo').innerHTML = `<b>${n(ordens.size)}</b> OS <span> / </span><b>${n(visiveis.length)}</b> listas <span> / </span><b>${n(criticas)}</b> críticas`;
  const porId = new Map(setores.map(setor => [setor.id, setor]));
  const svg = `<svg class="mf-connections" viewBox="0 0 1000 460" preserveAspectRatio="none" aria-hidden="true">
    <defs><marker id="mfArrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0L10 5L0 10" fill="currentColor" /></marker></defs>
    ${conexoes.map(([origem, destino, d]) => {
      const a = porId.get(origem), b = porId.get(destino);
      const cor = 'var(--mf-connection)';
      return `<g style="color:${cor}"><path class="mf-track" data-mf-rota="${origem}-${destino}" d="${d}"/><path class="mf-flow" d="${d}" marker-end="url(#mfArrow)"/><title>${a.nome} → ${b.nome}</title></g>`;
    }).join('')}</svg>`;
  el('mfMapa').innerHTML = svg + setores.map(setor => {
    const listas = setor.listas.filter(filtrar);
    const emSeparacao = setor.id === 'estoque' ? listas.filter(item => item.em_separacao) : [];
    const os = new Map();
    listas.forEach(item => os.set(String(item.id_os), (os.get(String(item.id_os)) || 0) + 1));
    const cor = setor.id === 'orcamento' ? 'var(--mf-route)' : setor.id === 'finalizado' ? 'var(--mf-muted)' : setor.total ? corFluxo(setor.risco) : 'var(--mf-muted)';
    return `<article class="mf-station${setor.id === 'finalizado' ? ' mf-bay' : ''}${emSeparacao.length ? ' mf-processing' : ''}${estado.setor === setor.id ? ' is-selected' : ''}${!listas.length ? ' is-empty' : ''}${setor.total && setor.risco >= .8 ? ' is-critical' : ''}" style="--x:${setor.x}%;--y:${setor.y}%;--signal:${cor}">
      <button class="mf-node" type="button" data-mf-setor="${setor.id}" aria-pressed="${estado.setor === setor.id}" title="${setor.nome}: ${setor.total} listas no total; maior espera ${setor.maiorEspera} dias; capacidade indicativa ${estado.limites.capacidade}">
        <svg class="mf-sector-icon" viewBox="0 0 24 24" aria-hidden="true">${desenhos[setor.id]}</svg><strong>${n(listas.length)}</strong><span>${setor.nome}</span>
        ${setor.id === 'finalizado' ? '<span class="mf-bay-floor" aria-hidden="true"></span>' : ''}
      </button>
      <span class="mf-station-caption">${setor.id === 'orcamento' ? 'Sem avaliação de status' : setor.total ? `${setor.criticas ? `${setor.criticas} crítica(s)` : setor.risco >= .4 ? 'Atenção' : 'Em dia'} · até ${setor.maiorEspera} dia(s)` : 'Sem fila'}</span>
      <span class="mf-station-load">${setor.id === 'finalizado' ? 'Baia · listas finalizadas' : `${setor.total}/${estado.limites.capacidade} listas na carga geral`}</span>
      ${emSeparacao.length ? `<div class="mf-processing-lists" aria-label="Listas em separação">${emSeparacao.map(item => `<button type="button" data-mf-lista="${escapeHtml(item.id)}" style="--mf-box-scale:${1 + (tamanhoCaixaLista(item) - 27) / 50};--mf-box-color:${corCaixaLista(item)}">
        <span class="mf-receiving-box${prazoVencido(item) ? ' mf-box-overdue' : ''}"${prazoVencido(item) ? ` title="Prazo vencido há ${-item.alerta.restante} dia(s)"` : ''}><svg class="mf-open-box" viewBox="0 0 64 60" aria-hidden="true"><path d="M12 24L32 32L52 24V46L32 55L12 46ZM12 24L3 15L23 7L32 16L41 7L61 15L52 24M32 32V55M12 24L32 16L52 24"/></svg>
        <span class="mf-material-stream" aria-hidden="true">${iconesMateriais.map((icone, i) => `<i style="--intake-x:${Math.round((Math.random() - .5) * 120)}px;--intake-y:${-45 - Math.round(Math.random() * 55)}px;--intake-duration:${2.4 + i * .17}s;--intake-delay:${-i * .65}s"><svg viewBox="0 0 24 24">${icone}</svg></i>`).join('')}</span></span>
        <b>OS ${escapeHtml(item.id_os)}</b><span>${escapeHtml(item.titulo)}</span></button>`).join('')}</div>` : ''}
      <div class="mf-os-strip" aria-label="OS em ${setor.nome}">${[...os].map(([id, total]) => `<button type="button" data-mf-os="${escapeHtml(id)}" data-setor="${setor.id}" title="OS ${escapeHtml(id)}: ${total} lista(s)">OS ${escapeHtml(id)} <b>${total}</b></button>`).join('') || '<small>Sem listas no filtro</small>'}</div>
    </article>`;
  }).join('');
  el('mfMapa').insertAdjacentHTML('beforeend', `<div class="mf-approval-gate" role="img" tabindex="0" aria-label="Aprovação da Ordem de Compra pela Diretoria. Etapa planejada, ainda sem bloqueio de movimentação." title="Aprovação da OC pela Diretoria: processo a definir. Por enquanto, esta cancela é apenas visual.">
    <svg viewBox="0 0 72 44" aria-hidden="true"><path class="mf-gate-post" d="M6 17h12v23H6zM2 40h20"/><rect class="mf-gate-arm" x="12" y="11" width="56" height="8" rx="1"/><path class="mf-gate-stripes" d="M22 11l-6 8m20-8l-6 8m20-8l-6 8m20-8l-6 8"/><circle class="mf-gate-hinge" cx="12" cy="20" r="3"/></svg>
    <span><b>Aprovação da OC</b><small>Diretoria · a definir</small></span>
  </div>`);
  const fila = visiveis.filter(item => !estado.setor || item.status === estado.setor)
    .sort((a, b) => b.alerta.risco - a.alerta.risco || b.alerta.dias - a.alerta.dias || Number(a.id) - Number(b.id));
  el('mfFilaTitulo').textContent = porId.get(estado.setor)?.nome || 'Todos os setores';
  el('mfFilaResumo').textContent = `${fila.length} lista(s) · maior atenção primeiro`;
  el('mfListas').innerHTML = fila.map(item => {
    const setor = porId.get(item.status);
    const prontas = Number(item.itens_prontos || 0), itens = Number(item.itens || 0);
    const progresso = itens ? Math.min(100, Math.round(prontas / itens * 100)) : 0;
    const prazo = Number(item.sem_prazo) === 1 || !item.prazo ? 'Sem prazo' : `Prazo ${String(item.prazo).slice(0, 10).split('-').reverse().join('/')}`;
    return `<button type="button" class="mf-lista" data-mf-lista="${escapeHtml(item.id)}" style="--signal:${corLista(item)}" title="Abrir esta lista no Controle de fluxo">
      <span class="mf-lista-top"><b>OS ${escapeHtml(item.id_os)}</b>${item.status === 'orcamento' ? '' : `<span class="mf-status">${item.alerta.rotulo}</span>`}</span>
      <strong>${escapeHtml(item.titulo)}</strong><span class="mf-client">${escapeHtml(item.cliente || item.os_descricao || 'Sem cliente informado')}</span>
      <span class="mf-lista-meta">${setor.nome} · ${item.alerta.dias} dia(s) · ${n(itens)} itens</span>
      ${item.em_separacao ? `<small class="mf-processing-description">Em separação por ${escapeHtml(item.separacao_responsavel || 'colaborador')}</small>` : ''}
      <span class="mf-lista-progress"><i style="width:${progresso}%"></i></span>
      <span class="mf-lista-bottom"><span>${prazo}</span><span>${progresso}% atendido</span></span>
      ${item.alerta.motivos.length ? `<small class="mf-reason">${escapeHtml(item.alerta.motivos.join(' · '))}</small>` : ''}
    </button>`;
  }).join('') || '<p class="mf-empty">Nenhuma lista encontrada para este filtro.</p>';
  renderCaixas(estado, visiveis);
}

function renderCaixas(estado, listas) {
  estado.animacoes.forEach(animacao => animacao.cancel());
  estado.animacoes.clear();
  estado.caixas = [];
  const grupos = new Map();
  for (const item of listas) {
    const rota = rotaEntreSetores(item.status_origem, item.status);
    const chave = item.em_separacao ? 'processando:estoque' : rota ? `${rota.chave}:${rota.reversa}` : `local:${item.status}`;
    if (!grupos.has(chave)) grupos.set(chave, []);
    grupos.get(chave).push({ item, rota });
  }
  for (const grupo of grupos.values()) {
    grupo.sort((a, b) => String(a.item.entrada_estagio || '').localeCompare(String(b.item.entrada_estagio || '')) || Number(a.item.id) - Number(b.item.id));
    grupo.forEach(({ item, rota }, indice) => {
      const box = document.createElement('button');
      box.type = 'button';
      box.className = `mf-box${prazoVencido(item) ? ' mf-box-overdue' : ''}${item.status === 'finalizado' ? ' mf-box-in-bay' : ''}${item.em_separacao ? ' mf-box-processing' : ''}`;
      box.dataset.mfLista = String(item.id);
      box.dataset.os = String(item.id_os);
      box.style.setProperty('--signal', corCaixaLista(item));
      const setor = SETORES_FLUXO.find(s => s.id === item.status);
      const origem = SETORES_FLUXO.find(s => s.id === item.status_origem);
      const caminho = origem ? `${origem.nome} → ${setor.nome}`
        : item.origem_setor === item.status ? `Lista criada em ${setor.nome}` : `Em ${setor.nome} · origem não registrada`;
      box.title = `OS ${item.id_os} · ${item.titulo}\n${caminho}\n${n(item.itens)} itens diferentes · Prioridade ${item.prioridade || 'normal'}${Number(item.sem_prazo) === 1 || !item.prazo ? ' · Sem prazo' : ''}\n${item.em_separacao ? `Em separação por ${item.separacao_responsavel || 'colaborador'}\n` : ''}${item.alerta.rotulo} · ${item.alerta.dias} dia(s) no setor${prazoVencido(item) ? ` · Prazo vencido há ${-item.alerta.restante} dia(s)` : ''}\nClique para abrir a lista`;
      box.setAttribute('aria-label', box.title);
      box.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 5 9-5M12 12v9M7 5l10 5v4"/></svg><span class="mf-box-label"></span>';
      box.querySelector('span').textContent = `OS ${item.id_os}`;
      el('mfMapa').appendChild(box);
      estado.caixas.push({ box, item, rota, indice, total: grupo.length });
    });
  }
  posicionarCaixas(estado, true);
  estado.movimentos.clear();
}

function medirNoNoMapa(elemento, rect) {
  const no = elemento.getBoundingClientRect();
  return {
    left: (no.left - rect.left) / rect.escala,
    right: (no.right - rect.left) / rect.escala,
    top: (no.top - rect.top) / rect.escala,
    width: no.width / rect.escala,
    height: no.height / rect.escala
  };
}

function ancorarSaidaConexao(desenho, mapa, rect, origem) {
  const no = mapa.querySelector(`.mf-node[data-mf-setor="${origem}"]`);
  if (!no || !rect.width || !rect.height) return desenho;
  const node = medirNoNoMapa(no, rect);
  const cx = node.left + node.width / 2;
  const cy = node.top + node.height / 2;
  const raio = node.width / 2 + 6;
  const comandos = [...desenho.matchAll(/([MHV])([^MHV]+)/g)].map(c => ({ tipo: c[1], valores: c[2].trim().split(/[ ,]+/).map(Number) }));
  if (comandos.length < 2) return desenho;
  const inicio = comandos[0].valores;
  const primeiro = comandos[1];
  if (primeiro.tipo === 'H') {
    const dy = origem === 'compras' && primeiro.valores[0] < inicio[0]
      ? raio * .98
      : Math.max(-raio * .75, Math.min(raio * .75, inicio[1] / 460 * rect.height - cy));
    const sentido = primeiro.valores[0] >= inicio[0] ? 1 : -1;
    inicio[0] = (cx + sentido * Math.sqrt(raio * raio - dy * dy)) / rect.width * 1000;
    inicio[1] = (cy + dy) / rect.height * 460;
  } else if (primeiro.tipo === 'V') {
    const dx = Math.max(-raio * .75, Math.min(raio * .75, inicio[0] / 1000 * rect.width - cx));
    const sentido = primeiro.valores[0] >= inicio[1] ? 1 : -1;
    inicio[0] = (cx + dx) / rect.width * 1000;
    inicio[1] = (cy + sentido * Math.sqrt(raio * raio - dx * dx)) / rect.height * 460;
  }
  return comandos.map(c => c.tipo + c.valores.join(' ')).join('');
}

function aproximarFlechas(mapa, rect) {
  for (const [origem, destino, desenho] of conexoes) {
    if (destino === 'finalizado') {
      const path = mapa.querySelector(`[data-mf-rota="${origem}-${destino}"]`);
      if (path) {
        const d = suavizarConexao(ancorarSaidaConexao(desenho, mapa, rect, origem), rect.width, rect.height);
        path.setAttribute('d', d);
        path.parentElement.querySelector('.mf-flow').setAttribute('d', d);
      }
      continue;
    }
    const path = mapa.querySelector(`[data-mf-rota="${origem}-${destino}"]`);
    const no = mapa.querySelector(`.mf-node[data-mf-setor="${destino}"]`);
    if (!path || !no) continue;
    const node = medirNoNoMapa(no, rect);
    const cx = node.left + node.width / 2, cy = node.top + node.height / 2;
    const raio = node.width / 2 + 6;
    const comandos = [...desenho.matchAll(/([MHV])([^MHV]+)/g)].map(c => ({ tipo: c[1], valores: c[2].trim().split(/[ ,]+/).map(Number) }));
    const ultimo = comandos.at(-1);
    let x = 0, y = 0;
    for (const c of comandos.slice(0, -1)) {
      if (c.tipo === 'M') [x, y] = c.valores;
      else if (c.tipo === 'H') x = c.valores[0];
      else y = c.valores[0];
    }
    if (ultimo.tipo === 'H') {
      const dy = origem === 'estoque' && destino === 'compras'
        ? raio * .4
        : Math.max(-raio * .75, Math.min(raio * .75, y / 460 * rect.height - cy));
      const direcao = ultimo.valores[0] > x ? 1 : -1;
      ultimo.valores[0] = (cx - direcao * (Math.sqrt(raio * raio - dy * dy) + 8)) / rect.width * 1000;
      const vertical = comandos.slice(0, -1).reverse().find(c => c.tipo === 'V');
      if (vertical) vertical.valores[0] = (cy + dy) / rect.height * 460;
      else comandos[0].valores[1] = (cy + dy) / rect.height * 460;
    } else if (ultimo.tipo === 'V') {
      const dx = Math.max(-raio * .75, Math.min(raio * .75, x / 1000 * rect.width - cx));
      const direcao = ultimo.valores[0] > y ? 1 : -1;
      ultimo.valores[0] = (cy - direcao * (Math.sqrt(raio * raio - dx * dx) + 8)) / rect.height * 460;
      const horizontal = comandos.slice(0, -1).reverse().find(c => c.tipo === 'H');
      if (horizontal) horizontal.valores[0] = (cx + dx) / rect.width * 1000;
      else comandos[0].valores[0] = (cx + dx) / rect.width * 1000;
    }
    const d = suavizarConexao(ancorarSaidaConexao(comandos.map(c => c.tipo + c.valores.join(' ')).join(''), mapa, rect, origem), rect.width, rect.height);
    path.setAttribute('d', d);
    path.parentElement.querySelector('.mf-flow').setAttribute('d', d);
  }
}

function atualizarConexoesSeparacao(mapa, rect) {
  const svg = mapa.querySelector('.mf-connections');
  if (!svg || !rect.width || !rect.height) return;
  let grupo = svg.querySelector('.mf-receiving-connections');
  if (!grupo) {
    grupo = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    grupo.setAttribute('class', 'mf-receiving-connections');
    svg.appendChild(grupo);
  }
  const setor = mapa.querySelector('.mf-processing .mf-node');
  if (!setor) { grupo.replaceChildren(); return; }
  const no = medirNoNoMapa(setor, rect);
  const x = valor => valor / rect.width * 1000;
  const y = valor => valor / rect.height * 460;
  grupo.innerHTML = [...mapa.querySelectorAll('.mf-receiving-box')].map(caixa => {
    const box = medirNoNoMapa(caixa, rect);
    const d = `M${x(box.right - box.width * .1875)} ${y(box.top + box.height * .6)}H${x(no.left - 22)}V${y(no.top + no.height / 2)}H${x(no.left - 6)}`;
    return `<path d="${suavizarConexao(d, rect.width, rect.height)}"/>`;
  }).join('');
}

function posicionarAprovacaoCompras(mapa, rect) {
  const cancela = mapa.querySelector('.mf-approval-gate');
  const compras = mapa.querySelector('[data-mf-setor="compras"]');
  const svg = mapa.querySelector('.mf-connections');
  if (!cancela || !compras || !svg) return;
  const node = medirNoNoMapa(compras, rect);
  const cx = node.left + node.width / 2, cy = node.top + node.height / 2;
  const raio = node.width / 2 + 6, abertura = 18;
  const borda = cx + Math.sqrt(raio * raio - abertura * abertura);
  const desvio = borda + 24;
  const lateral = borda + Math.max(64, Math.min(120, rect.width - borda - 38));
  const x = valor => valor / rect.width * 1000, y = valor => valor / rect.height * 460;
  const acima = `M${x(borda)} ${y(cy - abertura)}H${x(desvio)}V${y(cy - 64)}H${x(lateral)}V${y(cy - 22)}`;
  const abaixo = `M${x(lateral)} ${y(cy + 22)}V${y(cy + 64)}H${x(desvio)}V${y(cy + abertura)}H${x(borda + 8)}`;
  let grupo = svg.querySelector('.mf-approval-loop');
  if (!grupo) {
    grupo = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    grupo.setAttribute('class', 'mf-approval-loop');
    grupo.style.color = 'var(--mf-connection)';
    svg.appendChild(grupo);
  }
  grupo.innerHTML = `<path class="mf-flow" d="${suavizarConexao(acima, rect.width, rect.height)}"/><path class="mf-flow" d="${suavizarConexao(abaixo, rect.width, rect.height)}" marker-end="url(#mfArrow)"/>`;
  cancela.style.left = `${lateral}px`;
  cancela.style.top = `${cy}px`;
}

function posicionarCaixas(estado, animar = false) {
  if (ativo !== estado) return;
  if (!animar) {
    estado.animacoes.forEach(animacao => animacao.cancel());
    estado.animacoes.clear();
  }
  const mapa = el('mfMapa');
  if (!mapa) return;
  const viewport = mapa.parentElement;
  const larguraUtil = viewport.clientWidth, alturaUtil = viewport.clientHeight;
  if (!larguraUtil || !alturaUtil) return;
  const modoTV = estado.root.classList.contains('mf-tv');
  const escala = Math.min(1, larguraUtil / (modoTV ? 1440 : 1280), alturaUtil / (modoTV ? 760 : 650));
  const largura = Math.floor(larguraUtil / escala), altura = Math.floor(alturaUtil / escala);
  mapa.style.width = `${largura}px`;
  mapa.style.height = `${altura}px`;
  mapa.style.transform = `scale(${escala})`;
  estado.dimensaoMapa = `${larguraUtil}:${alturaUtil}`;
  const { left, top } = mapa.getBoundingClientRect();
  const mapaRect = { left, top, width: largura, height: altura, escala };
  aproximarFlechas(mapa, mapaRect);
  posicionarAprovacaoCompras(mapa, mapaRect);
  mapa.querySelectorAll('.mf-local-entry').forEach(path => path.remove());
  const paths = new Map([...mapa.querySelectorAll('[data-mf-rota]')].map(path => [path.dataset.mfRota, path]));
  const metricas = new Map([...paths].map(([chave, path]) => {
    const tamanho = path.getTotalLength();
    const amostras = [];
    let distancia = 0;
    for (let i = 0; i <= 120; i++) {
      const p = path.getPointAtLength(tamanho * i / 120);
      const atual = { x: p.x * largura / 1000, y: p.y * altura / 460, t: i / 120 };
      if (amostras.length) distancia += Math.hypot(atual.x - amostras.at(-1).x, atual.y - amostras.at(-1).y);
      amostras.push({ ...atual, distancia });
    }
    return [chave, { tamanho, comprimento: distancia, amostras }];
  }));
  const ponto = (rota, fracao, deslocamento = 0) => {
    const path = paths.get(rota.chave);
    if (!path) return null;
    const metrica = metricas.get(rota.chave);
    const total = metrica.tamanho;
    const distancia = Math.max(0, Math.min(1, rota.reversa ? 1 - fracao : fracao)) * metrica.comprimento;
    const indice = Math.max(1, metrica.amostras.findIndex(p => p.distancia >= distancia));
    const a = metrica.amostras[indice - 1], b = metrica.amostras[indice];
    const t = a.t + (b.t - a.t) * (distancia - a.distancia) / (b.distancia - a.distancia || 1);
    const p = path.getPointAtLength(Math.max(0, Math.min(1, t)) * total);
    const q = path.getPointAtLength(Math.max(0, Math.min(1, t + (t > .99 ? -.001 : .001))) * total);
    const dx = (q.x - p.x) * largura / 1000, dy = (q.y - p.y) * altura / 460;
    const norma = Math.hypot(dx, dy) || 1;
    return { x: p.x * largura / 1000 - dy / norma * deslocamento, y: p.y * altura / 460 + dx / norma * deslocamento };
  };
  const reduzido = window.matchMedia('(prefers-reduced-motion: reduce)').matches || document.body.classList.contains('pref-sem-animacao');
  const pisoBaia = mapa.querySelector('.mf-bay-floor');
  const bayFloor = pisoBaia && medirNoNoMapa(pisoBaia, mapaRect);
  atualizarConexoesSeparacao(mapa, mapaRect);
  const caixasBaia = (estado.caixas || []).filter(c => c.item.status === 'finalizado')
    .sort((a, b) => Number(a.item.id) - Number(b.item.id));
  const indicesBaia = new Map(caixasBaia.map((c, i) => [String(c.item.id), i]));
  const noEstoque = mapa.querySelector('.mf-processing .mf-node');
  const caixaEstoque = noEstoque && medirNoNoMapa(noEstoque, mapaRect);
  const emSeparacao = (estado.caixas || []).filter(c => c.item.em_separacao).sort((a, b) => Number(a.item.id) - Number(b.item.id));
  const indicesSeparacao = new Map(emSeparacao.map((c, i) => [String(c.item.id), i]));
  const tamanhosFila = new Map();
  for (const caixa of estado.caixas || []) {
    const chave = caixa.rota ? caixa.rota.chave + ':' + caixa.rota.reversa : 'local:' + caixa.item.status;
    tamanhosFila.set(chave, Math.max(tamanhosFila.get(chave) || 0, tamanhoCaixaLista(caixa.item, modoTV)));
  }
  const maiorBaia = Math.max(27, ...caixasBaia.map(c => tamanhoCaixaLista(c.item, modoTV)));
  for (const caixa of estado.caixas || []) {
    const { box, item, rota, indice } = caixa;
    const tamanho = tamanhoCaixaLista(item, modoTV);
    const chaveFila = rota ? rota.chave + ':' + rota.reversa : 'local:' + item.status;
    const espacoFila = tamanhosFila.get(chaveFila) + 8;
    box.style.width = tamanho + 'px';
    box.style.height = tamanho + 'px';
    let alvo, fracao = 1, faixa = 0;
    const naBaia = item.status === 'finalizado' && bayFloor;
    const processando = item.em_separacao && caixaEstoque;
    if (processando) {
      const posicao = posicaoCaixaBaia(indicesSeparacao.get(String(item.id)), emSeparacao.length, 68, 38, 25);
      alvo = { x: caixaEstoque.left + caixaEstoque.width / 2 - 34 + posicao.x,
        y: caixaEstoque.top + caixaEstoque.height / 2 + 16 + posicao.y };
      box.style.width = `${Math.min(22, posicao.tamanho)}px`;
      box.style.height = `${Math.min(22, posicao.tamanho)}px`;
    } else if (naBaia) {
      const posicao = posicaoCaixaBaia(indicesBaia.get(String(item.id)), caixasBaia.length, bayFloor.width, bayFloor.height,
        maiorBaia + 8, maiorBaia);
      alvo = { x: bayFloor.left + posicao.x, y: bayFloor.top + posicao.y };
      box.style.width = `${Math.min(tamanho, posicao.tamanho)}px`;
      box.style.height = `${Math.min(tamanho, posicao.tamanho)}px`;
    } else if (rota && paths.has(rota.chave)) {
      const posicao = posicaoFilaEsteira(indice, metricas.get(rota.chave).comprimento, espacoFila);
      faixa = posicao.faixa;
      fracao = posicao.fracao;
      alvo = ponto(rota, fracao, faixa);
    } else {
      const setor = SETORES_FLUXO.find(s => s.id === item.status);
      alvo = { x: setor.x / 100 * largura - 105 - Math.floor(indice / 4) * espacoFila, y: setor.y / 100 * altura - 42 + indice % 4 * espacoFila };
      const entrada = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      entrada.classList.add('mf-local-entry', 'mf-flow');
      entrada.setAttribute('d', `M${(alvo.x - 60) / largura * 1000} ${alvo.y / altura * 460}H${(setor.x / 100 * largura - 70) / largura * 1000}`);
      entrada.style.color = 'var(--mf-connection)';
      mapa.querySelector('.mf-connections').appendChild(entrada);
    }
    if (!alvo) continue;
    box.style.left = `${alvo.x}px`;
    box.style.top = `${alvo.y}px`;
    const movimento = animar && estado.movimentos.get(String(item.id));
    const entrada = animar && !estado.vistas.has(String(item.id));
    const anterior = estado.posicoes.get(String(item.id));
    const avancoFila = animar && !movimento && !entrada && !processando && !naBaia && rota && anterior?.rota?.chave === rota.chave &&
      anterior.rota.reversa === rota.reversa && (Math.abs(anterior.fracao - fracao) > .001 || anterior.faixa !== faixa);
    estado.posicoes.set(String(item.id), { rota, fracao, faixa, alvo });
    estado.vistas.add(String(item.id));
    if ((!movimento && !entrada && !avancoFila) || reduzido) continue;
    const plano = movimento ? planejarMovimento(movimento.origem, item.status) : rota ? [rota] : [];
    const entradaLocal = entrada && !rota;
    if (!plano.length && !entradaLocal) continue;
    const partida = SETORES_FLUXO.find(s => s.id === (movimento?.origem || (entrada && item.status_origem)));
    const pontos = [(movimento?.origem === 'finalizado' || movimento?.iniciandoSeparacao) && anterior?.alvo ? anterior.alvo
      : entradaLocal ? { x: alvo.x - 60, y: alvo.y } : avancoFila ? ponto(rota, anterior.fracao, anterior.faixa)
      : partida ? { x: partida.x / 100 * largura, y: partida.y / 100 * altura } : ponto(plano[0], 0)];
    plano.forEach((trecho, index) => {
      const ultimo = index === plano.length - 1;
      const terminaNaCaixa = ultimo && rota && trecho.chave === rota.chave && trecho.reversa === rota.reversa;
      const fim = terminaNaCaixa ? fracao : 1;
      const inicio = movimento?.iniciandoSeparacao && anterior?.rota?.chave === trecho.chave ? anterior.fracao : 0;
      for (let passo = 0; passo <= 45; passo++) {
        const t = passo / 45;
        const p = ponto(trecho, avancoFila ? anterior.fracao + (fracao - anterior.fracao) * t : inicio + t * (fim - inicio),
          avancoFila ? anterior.faixa + (faixa - anterior.faixa) * t : terminaNaCaixa ? faixa * t : 0);
        if (p) pontos.push(p);
      }
    });
    if (naBaia) {
      const entradaX = bayFloor.left + bayFloor.width / 2;
      pontos.push({ x: entradaX, y: bayFloor.top }, { x: entradaX, y: alvo.y });
    }
    pontos.push(alvo);
    const distancias = [0];
    for (let i = 1; i < pontos.length; i++) distancias.push(distancias[i - 1] + Math.hypot(pontos[i].x - pontos[i - 1].x, pontos[i].y - pontos[i - 1].y));
    const distancia = distancias.at(-1) || 1;
    const animacao = box.animate(pontos.map((p, i) => ({ left: `${p.x}px`, top: `${p.y}px`, offset: distancias[i] / distancia })), {
      duration: avancoFila ? 900 : Math.min(9000, Math.max(3200, distancia * 7)),
      delay: entrada && !movimento ? Math.min(indice, 20) * 650 : 0,
      fill: 'backwards', easing: 'linear'
    });
    estado.animacoes.add(animacao);
    animacao.finished.catch(() => {}).finally(() => estado.animacoes.delete(animacao));
  }
}

async function abrirLista(item) {
  if (!item) return;
  if (ativo?.somenteVisualizacao) {
    ativo.os = String(item.id_os);
    ativo.setor = item.status;
    ativo.painelAberto = true;
    el('mfOS').value = ativo.os;
    render(ativo);
    const botao = [...el('mfListas').querySelectorAll('[data-mf-lista]')].find(botao => botao.dataset.mfLista === String(item.id));
    botao?.focus({ preventScroll: true });
    botao?.scrollIntoView({ block: 'nearest' });
    return;
  }
  sessionStorage.setItem('material_focus_os', item.id_os);
  sessionStorage.setItem('material_focus_lista', item.id);
  sessionStorage.removeItem('material_focus_fluxo');
  const { carregarPagina } = await import('../services/ui/page-loader.js');
  carregarPagina('/client/pages/lista_material.html');
}
