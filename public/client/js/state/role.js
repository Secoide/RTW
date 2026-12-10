export function getUserRole() {
  const papel = sessionStorage.getItem('papel') ?? localStorage.getItem('papel');
  const nivel = sessionStorage.getItem('nivel_acesso') ?? localStorage.getItem('nivel_acesso');
  
  return (papel && papel.trim()) || (nivel && nivel.trim()) || '';
}

export function podeGerenciarAusencias() {
  return podeAcaoRH('registrarAusencia');
}

export function podeEditarDadosPessoais(id) {
  const usuario = Number(sessionStorage.getItem('id_usuario'));
  return Number(id) > 0 && podeAcaoRH(Number(id) === usuario ? 'editarProprioPerfil' : 'editarDadosPessoais');
}

export function podeEditarDadosProfissionais() {
  return podeAcaoRH('editarDadosProfissionais');
}

export function podeVerResumoAnual() {
  const nivel = Number(sessionStorage.getItem('nivel_acesso'));
  return Number(sessionStorage.getItem('id_usuario')) === 999 || [4, 5, 6, 7, 99].includes(nivel);
}

let permissoesDinamicas = null;
let acoesRh = {};
let acoesProgramacao = {};
let acoesCalibracoes = {};
let carregamentoPermissoes = null;
const RECURSOS_PUBLICOS = new Set(['menu.inicio', 'menu.versao', 'menu.guia']);
const SELETOR_ACAO_CONTROLADA = '[data-rh-acao], [data-rh-bloqueado], [data-programacao-acao], [data-calibracoes-acao], [data-ferramentas-acao]';
const SELETOR_PERMISSOES = `[data-roles], [data-permission], [data-feature], ${SELETOR_ACAO_CONTROLADA}`;
const AVISO_PERMISSAO = 'Você não tem permissão para realizar esta ação.';
const titulosAcoes = new WeakMap();

function usuarioAdministrador() {
  return Number(sessionStorage.getItem('id_usuario')) === 999
    || Number(sessionStorage.getItem('nivel_acesso')) === 99
    || Number(localStorage.getItem('nivel_acesso')) === 99;
}

export function podeAcaoRH(acao) {
  return Boolean(acoesRh[acao]);
}

export function podeAcaoProgramacao(acao) {
  return Boolean(acoesProgramacao[acao]);
}

export function podeAcaoCalibracoes(acao) {
  return Boolean(acoesCalibracoes[acao]);
}

export function podeAcaoFerramentas(acao, recurso = 'menu.ferramentas') {
  const ferramentas = permissoesDinamicas?.['menu.ferramentas'];
  const propria = permissoesDinamicas?.[recurso];
  const regra = propria?.configurado ? propria : ferramentas;
  return usuarioAdministrador() || Boolean(ferramentas?.configurado && ferramentas.visualizar && regra?.visualizar && regra[acao]);
}

export async function carregarPermissoesDinamicas() {
  if (carregamentoPermissoes) return carregamentoPermissoes;

  const requisicao = fetch('/api/permissoes/minhas', {
    credentials: 'include',
    cache: 'no-store'
  })
    .then(res => res.ok ? res.json() : null)
    .then(dados => {
      if (carregamentoPermissoes !== requisicao) return permissoesDinamicas;
      permissoesDinamicas = dados?.permissoes || {};
      acoesRh = dados?.acoesRh || {};
      acoesProgramacao = dados?.acoesProgramacao || {};
      acoesCalibracoes = dados?.acoesCalibracoes || {};
      return permissoesDinamicas;
    })
    .catch(() => {
      if (carregamentoPermissoes !== requisicao) return permissoesDinamicas;
      // Se a tabela ainda não existir ou a API estiver indisponível,
      // mantém o comportamento legado baseado em data-roles.
      permissoesDinamicas = null;
      acoesRh = {};
      acoesProgramacao = {};
      acoesCalibracoes = {};
      return null;
    });

  carregamentoPermissoes = requisicao;
  return requisicao;
}

export async function recarregarPermissoesDinamicas() {
  carregamentoPermissoes = null;
  await carregarPermissoesDinamicas();
  aplicarPermissoes(document);
  return permissoesDinamicas;
}

function permissaoDoElemento(el) {
  if (el.dataset.rhBloqueado !== undefined) return false;
  if (el.dataset.calibracoesAcao) return podeAcaoCalibracoes(el.dataset.calibracoesAcao);
  if (el.dataset.ferramentasAcao) {
    const ferramenta = el.closest?.('[data-ferramentas-recurso]')?.dataset.ferramentasRecurso;
    return podeAcaoFerramentas(el.dataset.ferramentasAcao, ferramenta);
  }
  if (el.dataset.programacaoAcao) return podeAcaoProgramacao(el.dataset.programacaoAcao)
    && (!el.dataset.rhAcao || podeAcaoRH(el.dataset.rhAcao));
  if (el.dataset.rhAcao) {
    return el.dataset.rhAcao === 'editarDadosPessoais' && el.dataset.rhProprio
      ? podeEditarDadosPessoais(el.dataset.rhProprio)
      : podeAcaoRH(el.dataset.rhAcao);
  }
  const chave = el.dataset.permission || el.dataset.feature;
  const acao = el.dataset.permissionAction || 'visualizar';

  if (usuarioAdministrador()) return true;
  if (RECURSOS_PUBLICOS.has(chave)) return true;
  if (el.dataset.feature === 'tool.calibracoes' && Object.hasOwn(acoesCalibracoes, 'visualizar')) {
    return podeAcaoCalibracoes('visualizar');
  }
  if (chave === 'menu.ferramentas' && el.dataset.feature?.startsWith('tool.')) {
    return podeAcaoFerramentas(acao, el.dataset.feature);
  }

  const dinamica = chave && permissoesDinamicas?.[chave];
  if (dinamica?.configurado) {
    return Boolean(dinamica.visualizar && dinamica[acao]);
  }

  return canSee(el.getAttribute('data-roles'), getUserRole());
}

function aplicarAcaoControlada(el, permitido) {
  el.setAttribute('aria-disabled', String(!permitido));
  if (el.hasAttribute('data-rh-desabilitar') || el.hasAttribute('data-programacao-campo') || el.hasAttribute('data-ferramentas-campo')) {
    el.disabled = !permitido;
    return;
  }

  el.classList.remove('role-hidden');
  el.removeAttribute('aria-hidden');
  if (!permitido) {
    if (!titulosAcoes.has(el)) titulosAcoes.set(el, el.getAttribute('title'));
    el.setAttribute('title', AVISO_PERMISSAO);
    el.setAttribute('aria-description', AVISO_PERMISSAO);
  } else if (titulosAcoes.has(el)) {
    const titulo = titulosAcoes.get(el);
    if (titulo === null) el.removeAttribute('title');
    else el.setAttribute('title', titulo);
    el.removeAttribute('aria-description');
    titulosAcoes.delete(el);
  }
}

function impedirAcaoBloqueada(evento) {
  const origem = evento.type === 'submit' ? evento.submitter : evento.target;
  const acao = origem?.closest?.(SELETOR_ACAO_CONTROLADA);
  if (!acao || permissaoDoElemento(acao)) return;
  evento.preventDefault();
  evento.stopImmediatePropagation();
}

export function aplicarPermissoes(root = document) {
  const elementos = [];
  if (root?.nodeType === 1 && root.matches?.(SELETOR_PERMISSOES)) {
    elementos.push(root);
  }
  root?.querySelectorAll?.(SELETOR_PERMISSOES)
    .forEach(el => elementos.push(el));

  elementos.forEach(el => {
    const ok = permissaoDoElemento(el);
    if (el.matches(SELETOR_ACAO_CONTROLADA)) {
      aplicarAcaoControlada(el, ok);
      return;
    }
    el.classList.toggle('role-hidden', !ok);
    if (!ok) el.classList.remove('ativo');
    el.setAttribute('aria-hidden', ok ? 'false' : 'true');
    el.setAttribute('aria-disabled', ok ? 'false' : 'true');
  });
}

export function observarPermissoesPorRoles() {
  function aplicar(root = document) {
    aplicarPermissoes(root);
  }

  aplicar(document);
  document.addEventListener('click', impedirAcaoBloqueada, true);
  document.addEventListener('submit', impedirAcaoBloqueada, true);

  const observer = new MutationObserver(mutations => {
    mutations.forEach(m => {
      m.addedNodes.forEach(node => {
        if (node.nodeType !== 1) return; // só elementos

        if (node.hasAttribute?.('data-roles')) {
          aplicar(node);
        } else if (node.querySelectorAll) {
          aplicar(node);
        }
      });
    });
  });

  observer.observe(document.body, {
    childList: true,
    subtree: true
  });

  window.addEventListener('permissoes:atualizadas', recarregarPermissoesDinamicas);

  // Busca a configuração sem impedir a observação do menu carregado via fetch.
  carregarPermissoesDinamicas().then(() => aplicar(document));
}

export function canSee(rolesAttr, userRole) {
  if (!rolesAttr || !rolesAttr.trim()) return false;
  if (rolesAttr.trim() === '*') return true;

  const allowed = rolesAttr
    .split(',')
    .map(r => r.trim().toLowerCase())
    .filter(Boolean);

  const me = String(userRole).trim().toLowerCase();
  return allowed.includes(me);
}

