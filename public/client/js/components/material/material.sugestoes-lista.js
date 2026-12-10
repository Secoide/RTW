import { materialState as state } from '../../state/material.state.js';
import { escapeHtml } from '../../utils/material.utils.js';
import { miniaturaMaterial, aplicarImagemPadraoNasMiniaturas } from '../../utils/dom/material-miniatura.js';
import { quantidadeSugerida } from '../../utils/material/sugestoes.js';
import { salvarNovoMaterial, atualizarMaterial } from '../../services/api/material.save.js';
import { carregarMateriaisCompleto } from '../../bootstrap/material.load.js';

let atual = null, sessao = 0;
const painel = () => document.getElementById('materialSugestoesLista');
const contextoValido = origem => String(origem.os) === String(state.osSelecionada) &&
  String(origem.lista) === String(state.listaSelecionada) && state.modoVisualizacao === 'detalhe';

function fechar() {
  if (atual?.ocupado) return;
  sessao++;
  atual = null;
  painel()?.remove();
}

function quantidadeBase(origem) {
  const campo = origem.linha?.querySelector('[data-field="quantidade"]');
  return Number(campo ? campo.value : origem.quantidade);
}

function garantirPainel() {
  if (!painel()) document.getElementById('listaMaterial')?.insertAdjacentHTML('beforeend',
    '<aside id="materialSugestoesLista" class="material-sugestoes-panel" aria-label="Sugestões de materiais relacionados"></aside>');
  $('#radarCotacaoLista, #resumoFornecedoresSelecionados').removeClass('ativo').prop('hidden', true);
  $('#btnRadarCotacaoLista, #btnInfoFornecedoresLista').removeClass('ativo');
}

function renderizar() {
  const origem = atual;
  if (!origem || !painel()) return;
  const quantidade = quantidadeBase(origem);
  const selecionados = origem.itens.filter(item => item.selecionado && !item.salvo);
  const valido = selecionados.length > 0 && selecionados.every(item => Number.isFinite(Number(item.quantidade)) && Number(item.quantidade) > 0 && Number(item.quantidade) <= 9999999999.999999);
  painel().innerHTML = `<header><div><small>MATERIAIS RELACIONADOS</small><h2>Sugestões para a lista</h2></div><button type="button" data-sugestoes-fechar aria-label="Fechar sugestões" ${origem.ocupado ? 'disabled' : ''}>×</button></header>
    <div class="material-sugestoes-origem"><strong>${escapeHtml(origem.material.nome)}</strong><span>${escapeHtml(origem.material.codigo || '')} · ${Number.isFinite(quantidade) ? quantidade : '—'} ${escapeHtml(origem.material.unidade || 'un')}</span><small>OS ${escapeHtml(origem.os)} · ${escapeHtml(origem.tituloLista)}</small></div>
    <div class="material-sugestoes-opcoes"><span>${origem.itens.length} sugestão(ões)</span><button type="button" data-sugestoes-marcar ${origem.ocupado ? 'disabled' : ''}>${origem.itens.some(item => !item.salvo && !item.selecionado) ? 'Selecionar todas' : 'Desmarcar todas'}</button></div>
    <div class="material-sugestoes-itens">${origem.carregando ? '<p>Buscando materiais vinculados…</p>' : origem.itens.map((link, index) => {
      const item = link.material;
      const existe = state.dados.some(registro => String(registro.id_variacao) === String(link.id));
      return `<article data-sugestao="${index}" class="${link.salvo ? 'is-added' : ''}"><input type="checkbox" data-sugestao-marcar aria-label="Selecionar ${escapeHtml(item.nome)}" ${link.selecionado ? 'checked' : ''} ${origem.ocupado || link.salvo ? 'disabled' : ''}>
        ${miniaturaMaterial(item)}<div><strong>${escapeHtml(item.nome)}</strong><small>${escapeHtml([item.codigo, item.fabricante, item.atributos].filter(Boolean).join(' · '))}</small>
        <span>${link.salvo ? 'Adicionado à lista' : existe ? 'Já existe nesta lista' : link.proporcao == null ? 'Quantidade não cadastrada no vínculo' : `${quantidade || '—'} × ${link.proporcao} por ${escapeHtml(origem.material.unidade || 'un')}`}</span></div>
        <label>Quantidade<input data-sugestao-quantidade type="number" min="0.000001" max="9999999999.999999" step="any" placeholder="Informe" value="${escapeHtml(link.quantidade ?? '')}" ${origem.ocupado || link.salvo ? 'disabled' : ''}><small>${escapeHtml(item.unidade || 'un')}</small></label></article>`;
    }).join('') || '<p>Nenhum material relacionado cadastrado para este item.</p>'}</div>
    <p class="material-sugestoes-status" role="status">${escapeHtml(origem.mensagem || (origem.salvo ? 'Revise as quantidades e escolha o que adicionar.' : 'O item principal também será salvo ao anexar as sugestões.'))}</p>
    <footer><span>${selecionados.length} selecionado(s)</span><button type="button" data-sugestoes-anexar ${origem.ocupado || !valido || !Number.isFinite(quantidade) || quantidade <= 0 ? 'disabled' : ''}>${origem.ocupado ? 'Anexando…' : origem.salvo ? 'Anexar à lista' : 'Salvar item e anexar'}</button></footer>`;
  aplicarImagemPadraoNasMiniaturas(painel());
}

export async function mostrarSugestoesLista(material, linha, explicito = false) {
  if (atual?.ocupado) return;
  fechar();
  if (!material?.id || !state.osSelecionada || !state.listaSelecionada) return;
  const token = ++sessao;
  const lista = state.listasOS.find(lista => String(lista.id) === String(state.listaSelecionada));
  const registro = state.dados.find(item => String(item.id) === String(linha?.dataset.id));
  atual = { material, linha, os: state.osSelecionada, lista: state.listaSelecionada, tituloLista: lista?.titulo || 'Lista de materiais',
    quantidade: Number(registro?.quantidade ?? linha?.querySelector('[data-field="quantidade"]')?.value),
    salvo: registro?.id || null, itens: [], carregando: true, ocupado: false };
  if (explicito) { garantirPainel(); renderizar(); }
  try {
    const links = await $.get(`/api/materiais/variacao/${encodeURIComponent(material.id)}/relacionados`);
    if (token !== sessao || !atual || !contextoValido(atual)) return;
    atual.itens = links.map(link => ({ ...link, material: state.listaVariacoes.find(item => String(item.id) === String(link.id)),
      proporcao: link.quantidade, quantidade: quantidadeSugerida(quantidadeBase(atual), link.quantidade),
      selecionado: link.quantidade != null && !state.dados.some(item => String(item.id_variacao) === String(link.id)), salvo: false
    })).filter(link => link.material);
    atual.carregando = false;
    if (atual.itens.length || explicito) { garantirPainel(); renderizar(); }
  } catch {
    if (token !== sessao || !atual || !contextoValido(atual)) return;
    atual.carregando = false;
    atual.mensagem = 'Não foi possível carregar as sugestões. Selecione o material novamente para tentar.';
    garantirPainel(); renderizar();
  }
}

export function atualizarBotaoSugestoesLinha(material, linha) {
  linha?.querySelector('.material-ver-sugestoes')?.remove();
  if (!material) { fechar(); return; }
  if (Number(material.tem_relacionados) <= 0 || !material.tem_relacionados) return;
  const acoes = linha?.querySelector('.col-acoes');
  if (!acoes) return;
  const botao = document.createElement('button');
  botao.type = 'button';
  botao.className = 'material-ver-sugestoes';
  botao.title = 'Ver sugestões de materiais';
  botao.setAttribute('aria-label', botao.title);
  botao.innerHTML = '<i class="fa-solid fa-link" aria-hidden="true"></i>';
  const editar = acoes.querySelector('[data-action="editar"]');
  if (editar) editar.before(botao); else acoes.prepend(botao);
}

async function anexar() {
  const origem = atual;
  if (!origem || origem.ocupado || !contextoValido(origem)) { fechar(); return; }
  const itens = origem.itens.filter(item => item.selecionado && !item.salvo);
  if (!itens.length || itens.some(item => !Number.isFinite(Number(item.quantidade)) || Number(item.quantidade) <= 0 || Number(item.quantidade) > 9999999999.999999)) return;
  if (!origem.salvo && !origem.linha?.isConnected) { origem.mensagem = 'Selecione novamente o item principal antes de anexar.'; renderizar(); return; }
  origem.ocupado = true;
  origem.mensagem = '';
  const os = origem.os, lista = origem.lista;
  // Evita salvar o item principal em paralelo pelo botão da linha.
  const controles = origem.linha ? $(origem.linha).find('button, input') : $();
  const desabilitados = controles.toArray().map(campo => campo.disabled);
  controles.prop('disabled', true);
  renderizar();
  let adicionados = 0;
  try {
    if (!origem.salvo) {
      const resposta = await salvarNovoMaterial($(origem.linha));
      origem.salvo = resposta.id;
    } else if (origem.linha?.isConnected && origem.linha.classList.contains('editando')) {
      await atualizarMaterial($(origem.linha));
    }
    for (const link of itens) {
      await $.post('/api/materiais/os/cadastrar', { id_os: os, id_lista: lista, id_variacao: link.id, quantidade: Number(link.quantidade) });
      link.salvo = true;
      link.selecionado = false;
      adicionados++;
    }
    origem.mensagem = `${adicionados} material(is) relacionado(s) adicionado(s) à lista.`;
  } catch (erro) {
    origem.mensagem = `${adicionados ? `${adicionados} material(is) adicionado(s). ` : ''}${erro.responseJSON?.erro || 'Não foi possível concluir. Os itens já adicionados não serão enviados novamente.'}`;
  } finally {
    controles.each((i, campo) => { campo.disabled = desabilitados[i]; });
    if (contextoValido(origem)) {
      try { await carregarMateriaisCompleto(); } catch { origem.mensagem += ' Atualize a lista para ver os itens salvos.'; }
      origem.ocupado = false;
      if (atual === origem) renderizar();
    } else { origem.ocupado = false; fechar(); }
  }
}

export function initSugestoesLista() {
  fechar();
  $(document).off('.materialSugestoesLista');
  $(document).on('click.materialSugestoesLista', '[data-sugestoes-fechar]', fechar);
  $(document).on('click.materialSugestoesLista', '[data-sugestoes-anexar]', anexar);
  $(document).on('click.materialSugestoesLista', '.material-ver-sugestoes', function () {
    const item = state.dados.find(item => String(item.id) === String(this.closest('tr').dataset.id));
    const variacao = item?.id_variacao || this.closest('tr').querySelector('[data-field="id_variacao"]')?.value;
    const material = state.listaVariacoes.find(material => String(material.id) === String(variacao));
    if (material) mostrarSugestoesLista(material, this.closest('tr'), true);
  });
  $(document).on('change.materialSugestoesLista', '[data-sugestao-marcar]', function () {
    if (!atual || atual.ocupado) return;
    atual.itens[Number(this.closest('[data-sugestao]').dataset.sugestao)].selecionado = this.checked;
    renderizar();
  });
  $(document).on('input.materialSugestoesLista', '[data-sugestao-quantidade]', function () {
    if (!atual || atual.ocupado) return;
    const link = atual.itens[Number(this.closest('[data-sugestao]').dataset.sugestao)];
    link.quantidade = Number.isFinite(this.valueAsNumber) ? this.valueAsNumber : null;
    link.selecionado = Number.isFinite(link.quantidade) && link.quantidade > 0;
    this.closest('article').querySelector('[data-sugestao-marcar]').checked = link.selecionado;
    const selecionados = atual.itens.filter(item => item.selecionado && !item.salvo);
    painel().querySelector('footer > span').textContent = `${selecionados.length} selecionado(s)`;
    painel().querySelector('[data-sugestoes-anexar]').disabled = !selecionados.length ||
      selecionados.some(item => !Number.isFinite(Number(item.quantidade)) || Number(item.quantidade) <= 0 || Number(item.quantidade) > 9999999999.999999) || !Number.isFinite(quantidadeBase(atual)) || quantidadeBase(atual) <= 0;
  });
  $(document).on('click.materialSugestoesLista', '[data-sugestoes-marcar]', () => {
    if (!atual || atual.ocupado) return;
    const marcar = atual.itens.some(item => !item.salvo && !item.selecionado);
    atual.itens.forEach(item => { if (!item.salvo) item.selecionado = marcar; });
    renderizar();
  });
  $(document).on('input.materialSugestoesLista', '#tableMaterial [data-field="quantidade"]', function () {
    if (!atual || atual.ocupado || atual.linha !== this.closest('tr')) return;
    atual.quantidade = Number(this.value);
    atual.itens.forEach(item => { if (!item.salvo && item.proporcao != null) item.quantidade = quantidadeSugerida(atual.quantidade, item.proporcao); });
    renderizar();
  });
  $(document).on('material:item-salvo.materialSugestoesLista', (event, detalhe) => {
    if (!atual || atual.linha !== detalhe.linha) return;
    atual.salvo = detalhe.id;
    atual.quantidade = detalhe.quantidade;
    if (!atual.ocupado) renderizar();
  });
  $(document).on('click.materialSugestoesLista', '#cbxOS, #btnVoltarKanbanMaterial, #btnRadarCotacaoLista, #btnInfoFornecedoresLista, #listaMaterial .novo-registro .cancel, #listaMaterial .cancel-edit', fechar);
  $(document).on('change.materialSugestoesLista', '#cbxOS', fechar);
  $(document).on('keydown.materialSugestoesLista', event => { if (event.key === 'Escape') fechar(); });
}
