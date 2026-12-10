const state = {
  recursos: [],
  usuarios: [],
  cargos: [],
  setores: [],
  vinculos: [],
  delegacaoRh: null,
  filtro: 'todos',
  busca: '',
  buscaRecurso: '',
  origem: null,
  recurso: null,
  efetivas: null,
  rascunho: null
};

let consultaEfetivas;

const ACOES = [
  ['visualizar', 'Visualizar', 'Acesso à tela e aos registros'],
  ['adicionar', 'Adicionar / cadastrar', 'Criar novos registros'],
  ['editar', 'Editar', 'Alterar registros existentes'],
  ['excluir', 'Excluir', 'Remover registros']
];

const GRUPO_FERRAMENTAS = ['menu.ferramentas', 'tool.calibracoes', 'tool.paineis', 'tool.numdocs'];

const ROTULOS_ORIGEM = {
  setor: 'Setor',
  cargo: 'Cargo',
  usuario: 'Próprio usuário',
  administrador: 'Administrador',
  sistema: 'Padrão do sistema',
  empresa: 'Plano da empresa'
};

const ACOES_PROGRAMACAO = {
  visualizar: 'Consultar a programação e os detalhes das OS',
  adicionar: 'Cadastrar OS, anexar PDFs e vincular painéis',
  editar: 'Alterar OS, equipes, prioridade e anotações, além de exportar',
  excluir: 'Remover colaboradores da OS, anexos e vínculos de painéis'
};
const DESCRICOES_ACOES = {
  'menu.programacao': ACOES_PROGRAMACAO,
  'menu.rh': { editar: 'Alterar setor, dados do colaborador e anexos' },
  'tool.calibracoes': {
    visualizar: 'Consultar equipamentos, calendário e certificados',
    adicionar: 'Cadastrar equipamentos, importar e anexar certificados',
    editar: 'Alterar dados, compartilhar certificados e imprimir o calendário',
    excluir: 'Remover equipamentos e certificados'
  }
};

function escapeHtml(valor = '') {
  return String(valor)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function alvoChave(tipo, id) {
  return `${tipo}:${id}`;
}

function obterAlvos() {
  const usuarios = state.usuarios.map(usuario => ({
    tipo: 'usuario',
    id: usuario.id,
    nome: usuario.nome,
    detalhe: usuario.cargo || 'Sem cargo',
    icone: 'fa-user',
    podeEditarRh: usuario.podeEditarRh,
    idCargo: Number(usuario.id_cargo) || null,
    idSetor: Number(usuario.id_setor) || null
  }));
  const cargos = state.cargos.map(cargo => ({
    tipo: 'cargo',
    id: cargo.id,
    nome: cargo.nome,
    detalhe: cargo.setor || 'Sem setor',
    icone: 'fa-briefcase',
    idsetor: Number(cargo.idsetor) || null
  }));
  const setores = state.setores.map(setor => ({
    tipo: 'setor',
    id: setor.id,
    nome: setor.nome,
    detalhe: 'Setor',
    icone: 'fa-building'
  }));
  return [...usuarios, ...cargos, ...setores];
}

function obterVinculosOrigem(origem) {
  if (!origem) return [];
  return state.vinculos.filter(v => v.tipo === origem.tipo && Number(v.idAlvo) === Number(origem.id));
}

function obterOrigensAplicaveis(origem) {
  if (!origem) return [];

  const origens = [{ tipo: origem.tipo, id: Number(origem.id) }];

  if (origem.tipo === 'usuario') {
    if (origem.idCargo) origens.push({ tipo: 'cargo', id: Number(origem.idCargo) });
    if (origem.idSetor) origens.push({ tipo: 'setor', id: Number(origem.idSetor) });
  }

  if (origem.tipo === 'cargo' && origem.idsetor) {
    origens.push({ tipo: 'setor', id: Number(origem.idsetor) });
  }

  return origens.filter((item, index, lista) => lista.findIndex(outro =>
    outro.tipo === item.tipo && outro.id === item.id
  ) === index);
}

function obterVinculosAplicaveis(origem) {
  const origens = obterOrigensAplicaveis(origem);
  return state.vinculos
    .filter(vinculo => origens.some(item =>
      item.tipo === vinculo.tipo && item.id === Number(vinculo.idAlvo)
    ))
    .map(vinculo => ({
      ...vinculo,
      origemAplicavel: origens.find(item =>
        item.tipo === vinculo.tipo && item.id === Number(vinculo.idAlvo)
      )
    }));
}

function obterNomeOrigem(tipo, id) {
  const lista = tipo === 'cargo' ? state.cargos : tipo === 'setor' ? state.setores : state.usuarios;
  return lista.find(item => Number(item.id) === Number(id))?.nome;
}

function obterDescricaoOrigem(tipo, id) {
  const nome = obterNomeOrigem(tipo, id) || 'Origem não identificada';
  if (tipo === 'cargo') return `Permissão herdada do cargo: ${nome}`;
  if (tipo === 'setor') return `Permissão herdada do setor: ${nome}`;
  return `Permissão direta do usuário: ${nome}`;
}

function obterRotuloTipoOrigem(tipo) {
  if (tipo === 'cargo') return 'Cargo selecionado';
  if (tipo === 'setor') return 'Setor selecionado';
  return 'Usuário selecionado';
}

function obterVinculo(origem, recurso) {
  return state.vinculos.find(v =>
    v.tipo === origem?.tipo &&
    Number(v.idAlvo) === Number(origem?.id) &&
    v.recurso === recurso
  );
}

function obterDestinoAcesso(recurso) {
  const acesso = state.efetivas?.[recurso];
  if (state.delegacaoRh || !['setor', 'cargo'].includes(acesso?.origem)) return null;

  const alvos = acesso.origem === 'setor' ? state.setores : state.cargos;
  const alvo = alvos.find(item => Number(item.id) === Number(acesso.idOrigem));
  const tela = state.recursos.find(item => item.chave === acesso.recursoOrigem);
  return alvo && tela ? { tipo: acesso.origem, id: alvo.id, nome: alvo.nome, tela } : null;
}

function mostrarMensagem(texto, tipo = '') {
  const elemento = document.getElementById('permissoesMensagem');
  if (!elemento) return;
  elemento.textContent = texto || '';
  elemento.className = `permissoes-alerta ${tipo}`.trim();
  if (texto) window.setTimeout(() => {
    if (elemento.textContent === texto) elemento.textContent = '';
  }, 3500);
}

async function carregarConfiguracao() {
  const resposta = await fetch('/api/permissoes/configuracao', {
    credentials: 'include',
    cache: 'no-store'
  });
  const dados = await resposta.json().catch(() => ({}));
  if (!resposta.ok) throw new Error(dados.mensagem || 'Não foi possível carregar as permissões.');

  const permitidos = Array.isArray(dados.recursosLiberados)
    ? new Set(dados.recursosLiberados)
    : null;
  state.recursos = (Array.isArray(dados.recursos) ? dados.recursos : [])
    .filter(recurso => !permitidos || permitidos.has(recurso.chave));
  state.usuarios = Array.isArray(dados.usuarios) ? dados.usuarios : [];
  state.cargos = Array.isArray(dados.cargos) ? dados.cargos : [];
  state.setores = Array.isArray(dados.setores) ? dados.setores : [];
  state.delegacaoRh = dados.delegacaoRh || null;
  state.vinculos = (Array.isArray(dados.vinculos) ? dados.vinculos : [])
    .filter(vinculo => !permitidos || permitidos.has(vinculo.recurso));
}

async function carregarPermissoesEfetivas() {
  consultaEfetivas?.abort();
  state.efetivas = null;
  const estado = document.getElementById('permissoesEstadoEfetivas');
  if (estado) estado.textContent = '';
  if (state.origem?.tipo !== 'usuario') return;

  const consulta = new AbortController();
  consultaEfetivas = consulta;
  if (estado) estado.textContent = 'Consultando o acesso do usuário…';
  try {
    const resposta = await fetch(`/api/permissoes/usuarios/${encodeURIComponent(state.origem.id)}/efetivas`, {
      credentials: 'include',
      cache: 'no-store',
      signal: consulta.signal
    });
    const dados = await resposta.json();
    if (!resposta.ok) throw new Error(dados.mensagem || 'Não foi possível consultar o acesso do usuário.');
    if (consulta.signal.aborted) return;
    state.efetivas = dados.permissoes;
    if (estado) estado.textContent = '';
    renderizarTelas();
    renderizarEditor();
  } catch (erro) {
    if (!consulta.signal.aborted && estado) estado.textContent = erro.message;
  }
}

function renderizarAcessoEfetivo(recurso, detalhado = false) {
  const acesso = state.efetivas?.[recurso];
  if (!acesso) return '';

  const tipo = Object.hasOwn(ROTULOS_ORIGEM, acesso.origem) ? acesso.origem : '';
  const nome = tipo === 'cargo' || tipo === 'setor' ? obterNomeOrigem(tipo, acesso.idOrigem) : '';
  const origem = [ROTULOS_ORIGEM[tipo], nome].filter(Boolean).join(' · ');
  const via = recurso !== acesso.recursoOrigem && acesso.recursoOrigem === 'menu.ferramentas' ? 'via Ferramentas' : '';
  const descricao = [origem, via].filter(Boolean).join(' · ');
  const acoes = ACOES.filter(([chave]) => acesso.acoes.includes(chave));
  const origemColetiva = tipo === 'setor' || tipo === 'cargo';
  const acoesDaOrigem = origemColetiva ? acoes.filter(([chave]) => chave === 'visualizar') : acoes;
  const acoesIndividuais = origemColetiva ? acoes.filter(([chave]) => chave !== 'visualizar') : [];
  const rotulos = lista => lista.map(([chave, rotulo]) =>
    `<span class="permissoes-acao-efetiva">${chave === 'adicionar' && !detalhado ? 'Adicionar' : rotulo}</span>`
  ).join('');
  const situacao = descricao ? 'Sem acesso' : 'Sem regra configurada';
  return `
    <span class="permissoes-efetivas">
      ${descricao ? `<span class="permissoes-origem-efetiva ${tipo}" title="${escapeHtml(descricao)}">${escapeHtml(descricao)}</span>` : ''}
      <span class="permissoes-acoes-efetivas">${rotulos(acoesDaOrigem) || `<span class="permissoes-sem-acesso">${situacao}</span>`}</span>
      ${acoesIndividuais.length ? `
        <span class="permissoes-origem-efetiva usuario">Próprio usuário</span>
        <span class="permissoes-acoes-efetivas">${rotulos(acoesIndividuais)}</span>` : ''}
    </span>`;
}

function renderizarAlvos() {
  const lista = document.getElementById('permissoesListaAlvos');
  const contador = document.getElementById('permissoesAlvosContador');
  if (!lista) return;

  const termo = state.busca.toLowerCase();
  const alvos = obterAlvos().filter(alvo => {
    const tipoOk = state.filtro === 'todos' || state.filtro === alvo.tipo;
    const textoOk = !termo || `${alvo.id} ${alvo.nome} ${alvo.detalhe}`.toLowerCase().includes(termo);
    return tipoOk && textoOk;
  });
  if (contador) contador.textContent = alvos.length;

  if (!alvos.length) {
    lista.innerHTML = '<div class="permissoes-vazio">Nenhuma origem encontrada.</div>';
    requestAnimationFrame(desenharLinhas);
    return;
  }

  lista.innerHTML = alvos.map(alvo => {
    const selecionado = state.origem && state.origem.tipo === alvo.tipo && Number(state.origem.id) === Number(alvo.id);
    const quantidade = obterVinculosOrigem(alvo).length;
    return `
      <div class="permissoes-alvo ${selecionado ? 'selecionado' : ''}"
           data-alvo-tipo="${alvo.tipo}" data-alvo-id="${alvo.id}"
           title="Clique para selecionar">
        <span class="permissoes-alvo-icone"><i class="fa-solid ${alvo.icone}"></i></span>
        <span class="permissoes-alvo-nome">${escapeHtml(alvo.nome)}<small class="permissoes-alvo-detalhe">${escapeHtml(alvo.detalhe)}</small></span>
        <span class="permissoes-alvo-vinculos">${quantidade ? `${quantidade} tela${quantidade === 1 ? '' : 's'}` : ''}</span>
      </div>
    `;
  }).join('');
  requestAnimationFrame(desenharLinhas);
}

function recursoVisivel(recurso) {
  if (!recurso.chave.startsWith('tool.') || state.origem?.tipo !== 'usuario') return true;
  const acesso = state.efetivas?.[recurso.chave];
  return Boolean(acesso && acesso.origem !== 'empresa');
}

function renderizarTelas() {
  const container = document.getElementById('permissoesTelas');
  if (!container) return;

  if (!state.recursos.length) {
    container.innerHTML = '<div class="permissoes-vazio">Nenhuma tela cadastrada.</div>';
    return;
  }

  const termo = state.buscaRecurso.toLowerCase();
  const recursos = state.recursos.filter(recurso => {
    if (!recursoVisivel(recurso)) return false;
    if (!termo) return true;
    return `${recurso.nome} ${recurso.chave} ${recurso.descricao || ''}`.toLowerCase().includes(termo);
  });
  const vinculosOrigem = obterVinculosAplicaveis(state.origem);
  if (!recursos.length) {
    container.innerHTML = '<div class="permissoes-vazio">Nenhuma tela encontrada.</div>';
    return;
  }
  const renderizarCartao = recurso => {
    const usuarioSelecionado = state.origem?.tipo === 'usuario';
    const vinculos = usuarioSelecionado ? [] : vinculosOrigem.filter(item => item.recurso === recurso.chave);
    const selecionada = state.recurso === recurso.chave;
    const badges = vinculos.map(vinculo => {
      const tipo = vinculo.origemAplicavel?.tipo || vinculo.tipo;
      const descricao = obterDescricaoOrigem(tipo, vinculo.idAlvo);
      const icone = tipo === 'cargo' ? 'fa-briefcase' : tipo === 'setor' ? 'fa-building' : 'fa-user';
      return `<span class="permissoes-tela-badge ${tipo}" title="${escapeHtml(descricao)}" aria-label="${escapeHtml(descricao)}"><i class="fa-solid ${icone}"></i></span>`;
    }).join('');
    return `
      <button type="button" class="permissoes-tela ${selecionada ? 'selecionada' : ''}"
              data-recurso="${escapeHtml(recurso.chave)}" aria-pressed="${selecionada}" title="Configurar ${escapeHtml(recurso.nome)}">
        <span class="permissoes-tela-identidade">
          <i class="fa-solid ${escapeHtml(recurso.icone || 'fa-lock')}" aria-hidden="true"></i>
          <span class="permissoes-tela-nome">${escapeHtml(recurso.nome)}</span>
        </span>
        ${badges ? `<span class="permissoes-tela-vinculos">${badges}</span>` : ''}
        ${usuarioSelecionado ? renderizarAcessoEfetivo(recurso.chave) : ''}
      </button>
    `;
  };

  const ferramentas = GRUPO_FERRAMENTAS.map(chave => recursos.find(recurso => recurso.chave === chave)).filter(Boolean);
  const restantes = recursos.filter(recurso => !GRUPO_FERRAMENTAS.includes(recurso.chave));
  const grupoFerramentas = ferramentas.length
    ? `<div class="permissoes-grupo-ferramentas" role="group" aria-label="Ferramentas">${ferramentas.map(renderizarCartao).join('')}</div>`
    : '';
  container.innerHTML = grupoFerramentas + restantes.map(renderizarCartao).join('');
  requestAnimationFrame(desenharLinhas);
}

function renderizarEditor() {
  const editor = document.getElementById('permissoesEditorConteudo');
  if (!editor) return;

  if (!state.origem) {
    editor.innerHTML = `
      <div class="permissoes-editor-vazio">
        <strong>Selecione um usuário, cargo ou setor</strong>
        <span>Em seguida, escolha a tela.</span>
      </div>`;
    return;
  }

  const recurso = state.recursos.find(item => item.chave === state.recurso && recursoVisivel(item));
  if (!recurso) {
    editor.innerHTML = `
      <div class="permissoes-selecao">
        <small>${obterRotuloTipoOrigem(state.origem.tipo)}</small>
        <strong>${escapeHtml(state.origem.nome)}</strong>
      </div>
      <div class="permissoes-editor-vazio">
        <strong>Selecione uma tela</strong>
      </div>`;
    return;
  }

  const vinculo = obterVinculo(state.origem, recurso.chave);
  const valores = state.rascunho || vinculo;
  const delegacao = state.delegacaoRh;
  const podeSalvar = !delegacao || state.origem.podeEditarRh;
  const usuarioSelecionado = state.origem.tipo === 'usuario';
  const aguardandoAcesso = usuarioSelecionado && !vinculo && state.efetivas === null;
  const acessoEfetivo = usuarioSelecionado ? renderizarAcessoEfetivo(recurso.chave, true) : '';
  const acesso = usuarioSelecionado ? state.efetivas?.[recurso.chave] : null;
  const visualizacaoHerdada = acesso?.recursoOrigem === recurso.chave && ['setor', 'cargo'].includes(acesso.origem);
  const acoesEditaveis = usuarioSelecionado ? ACOES : ACOES.filter(([chave]) => chave === 'visualizar');
  const destinoAcesso = usuarioSelecionado ? obterDestinoAcesso(recurso.chave) : null;
  const tituloAtalho = destinoAcesso
    ? `Configurar ${destinoAcesso.tela.nome} para ${ROTULOS_ORIGEM[destinoAcesso.tipo].toLowerCase()} ${destinoAcesso.nome}`
    : '';

  editor.innerHTML = `
    <div class="permissoes-selecao" tabindex="-1">
      <small>${obterRotuloTipoOrigem(state.origem.tipo)}</small>
      <strong>${escapeHtml(state.origem.nome)}</strong>
    </div>
    <div class="permissoes-recurso">
      <i class="fa-solid ${escapeHtml(recurso.icone || 'fa-lock')}"></i>
      <div><strong>${escapeHtml(recurso.nome)}</strong><small>${escapeHtml(recurso.descricao || recurso.chave)}</small></div>
    </div>
    ${destinoAcesso ? `
      <button type="button" class="permissoes-resumo-efetivo" data-abrir-origem-acesso title="${escapeHtml(tituloAtalho)}">
        <span class="permissoes-resumo-efetivo-titulo"><strong>Acesso atual</strong><i class="fa-solid fa-arrow-right" aria-hidden="true"></i></span>
        ${acessoEfetivo}
      </button>` : acessoEfetivo ? `
      <div class="permissoes-resumo-efetivo"><strong>Acesso atual</strong>${acessoEfetivo}</div>` : ''}
    ${usuarioSelecionado ? `
      <h3 class="permissoes-regra-titulo">Regra individual</h3>
      <p class="permissoes-regra-dica">Marque as ações que este usuário poderá executar quando tiver acesso à tela.</p>` : ''}
    <div class="permissoes-checks" data-tour="permissoes-acoes">
      ${acoesEditaveis.map(([chave, nome, descricao]) => {
        const herdada = chave === 'visualizar' && visualizacaoHerdada;
        const marcada = herdada || !valores ? acesso?.acoes.includes(chave) : valores[chave];
        const bloqueada = herdada || aguardandoAcesso || !podeSalvar || (delegacao && !delegacao.acoes.includes(chave));
        const ajuda = herdada ? `Definido pelo ${acesso.origem}` : DESCRICOES_ACOES[recurso.chave]?.[chave] || descricao;
        return `
          <label class="permissoes-check">
            <input type="checkbox" data-permissao-acao="${chave}" ${herdada ? 'data-visualizacao-herdada' : ''} ${marcada ? 'checked' : ''} ${bloqueada ? 'disabled' : ''}>
            <span>${nome}</span><small>${ajuda}</small>
          </label>`;
      }).join('')}
    </div>
    <div class="permissoes-editor-acoes">
      <button type="button" class="permissoes-btn permissoes-btn-salvar" id="btnSalvarVinculo" data-tour="permissoes-salvar" ${podeSalvar ? '' : 'data-rh-bloqueado'} ${aguardandoAcesso ? 'disabled' : ''}><i class="fa-solid fa-floppy-disk" aria-hidden="true"></i> Salvar</button>
      <button type="button" class="permissoes-btn permissoes-btn-remover" id="btnRemoverVinculo" data-tour="permissoes-remover" ${delegacao ? 'data-rh-bloqueado' : vinculo ? '' : 'disabled'} title="Remover este vínculo" aria-label="Remover vínculo">
        <i class="fa-solid fa-link-slash" aria-hidden="true"></i>
      </button>
    </div>
  `;
}

function iniciarTourPermissoes() {
  const botao = document.getElementById('btnTourPermissoes');
  if (!botao || botao.dataset.tourBound === 'true') return;
  botao.dataset.tourBound = 'true';

  botao.addEventListener('click', () => {
    const driverFactory = window.driver?.js?.driver || window.driver?.driver;
    if (typeof driverFactory !== 'function') {
      mostrarMensagem('O tour está temporariamente indisponível.', 'erro');
      return;
    }

    const primeiraOrigem = state.origem || obterAlvos()[0];
    const primeiroRecurso = state.recurso || state.recursos[0]?.chave;
    if (primeiraOrigem && (!state.origem || state.origem.id !== primeiraOrigem.id || state.origem.tipo !== primeiraOrigem.tipo)) {
      selecionarOrigem(primeiraOrigem.tipo, primeiraOrigem.id);
    }
    if (primeiroRecurso && state.recurso !== primeiroRecurso) selecionarRecurso(primeiroRecurso);

    requestAnimationFrame(() => {
      const tour = driverFactory({
        showProgress: true,
        animate: true,
        allowClose: true,
        overlayColor: '#000000',
        overlayOpacity: 0.78,
        nextBtnText: 'Próximo',
        prevBtnText: 'Voltar',
        doneBtnText: 'Concluir',
        progressText: '{{current}} de {{total}}',
        popoverClass: 'permissoes-tour',
        steps: [
          {
            element: '#permissoesPage',
            popover: {
              title: 'Central de permissões',
              description: 'Aqui você libera o acesso às telas e define quais ações cada usuário ou cargo poderá executar. As alterações ficam salvas no banco e não exigem novo deploy.'
            }
          },
          {
            element: '[data-tour="permissoes-origens"]',
            popover: {
              title: '1. Escolha a origem',
              description: 'O setor define quem pode visualizar a tela. Sem regra do setor, a visualização pode vir do cargo ou do usuário. As demais ações são configuradas por usuário.'
            }
          },
          {
            element: '[data-tour="permissoes-busca"]',
            popover: {
              title: 'Encontre rapidamente',
              description: 'Use a busca ou os filtros Todos, Usuários, Cargos e Setores para localizar a origem que deseja configurar.'
            }
          },
          {
            element: '[data-tour="permissoes-lista-alvos"]',
            popover: {
              title: 'Selecione uma origem',
              description: 'Clique no nome da origem para selecionar. As linhas mudam de cor conforme a permissão direta, de cargo ou de setor.'
            }
          },
          {
            element: '[data-tour="permissoes-telas"]',
            popover: {
              title: '2. Escolha a tela',
              description: 'Cada cartão representa uma área do sistema. Clique em uma tela para abrir as configurações da origem selecionada.'
            }
          },
          {
            element: '[data-tour="permissoes-busca-telas"]',
            popover: {
              title: 'Filtre as telas disponíveis',
              description: 'A busca considera o nome e a chave da tela. Só aparecem aqui os recursos liberados para a empresa no painel do dono.'
            }
          },
          {
            element: '[data-tour="permissoes-cartoes"]',
            popover: {
              title: 'Linhas e vínculos',
              description: 'Ao selecionar um usuário, cada cartão mostra a origem da visualização e as ações individuais. As linhas tracejadas indicam vínculos secundários ou acesso bloqueado.'
            }
          },
          {
            element: '[data-tour="permissoes-legenda"]',
            popover: {
              title: 'Entenda as cores das linhas',
              description: 'Verde indica permissão direta do usuário, amarelo indica permissão herdada do cargo e roxo indica permissão herdada do setor.'
            }
          },
          {
            element: '[data-tour="permissoes-editor"]',
            popover: {
              title: '3. Configure as ações',
              description: 'O painel da direita mostra qual origem e qual tela estão selecionadas. É aqui que você define os detalhes do acesso.'
            }
          },
          {
            element: '[data-tour="permissoes-acoes"]',
            popover: {
              title: 'Visualizar, adicionar, editar e excluir',
              description: 'Visualizar libera a tela. Adicionar/cadastrar, editar e excluir controlam as ações disponíveis nos formulários e comandos que usam essa permissão.'
            }
          },
          {
            element: '[data-tour="permissoes-salvar"]',
            popover: {
              title: 'Salve a alteração',
              description: 'Depois de marcar os checks, clique em Salvar. O acesso é aplicado na próxima atualização da interface do usuário.'
            }
          },
          {
            element: '[data-tour="permissoes-remover"]',
            popover: {
              title: 'Remova uma exceção',
              description: 'O botão de corrente quebrada remove o vínculo. O sistema passa a considerar as regras que ainda estiverem configuradas para a tela.'
            }
          },
          {
            element: '#btnTourPermissoes',
            popover: {
              title: 'Abra este tour quando precisar',
              description: 'O botão ? no canto superior permanece disponível para consultar estas orientações novamente.'
            }
          }
        ]
      });
      tour.drive();
    });
  });
}

function definirFiltroAlvos(filtro) {
  state.filtro = filtro;
  document.querySelectorAll('[data-filtro-alvo]').forEach(item => {
    const ativo = item.dataset.filtroAlvo === filtro;
    item.classList.toggle('ativo', ativo);
    item.setAttribute('aria-pressed', String(ativo));
  });
}

function selecionarOrigem(tipo, id, recurso = state.recurso) {
  const alvo = obterAlvos().find(item => item.tipo === tipo && Number(item.id) === Number(id));
  if (!alvo) return;
  state.origem = alvo;
  state.recurso = recurso;
  state.rascunho = null;
  carregarPermissoesEfetivas();
  renderizarAlvos();
  renderizarTelas();
  renderizarEditor();
}

function abrirConfiguracaoOrigem() {
  const destino = obterDestinoAcesso(state.recurso);
  if (!destino) return;

  if (state.filtro !== 'todos') definirFiltroAlvos(destino.tipo);
  state.busca = '';
  document.getElementById('permissoesBuscaAlvo').value = '';
  if (destino.tela.chave !== state.recurso) {
    state.buscaRecurso = '';
    document.getElementById('permissoesBuscaRecurso').value = '';
  }
  selecionarOrigem(destino.tipo, destino.id, destino.tela.chave);
  document.querySelector('#permissoesEditorConteudo .permissoes-selecao')?.focus();
}

function selecionarRecurso(chave) {
  if (!state.origem) {
    mostrarMensagem('Selecione um usuário, cargo ou setor antes de escolher a tela.', 'erro');
    return;
  }
  state.recurso = chave;
  state.rascunho = null;
  renderizarTelas();
  renderizarEditor();
  requestAnimationFrame(desenharLinhas);
}

function coletarRascunho() {
  const valores = {};
  document.querySelectorAll('[data-permissao-acao]').forEach(input => {
    if (input.hasAttribute('data-visualizacao-herdada')) {
      valores.visualizar = Boolean(obterVinculo(state.origem, state.recurso)?.visualizar);
      return;
    }
    valores[input.dataset.permissaoAcao] = input.checked;
  });
  return valores;
}

async function salvarVinculo() {
  if (!state.origem || !state.recurso || (state.delegacaoRh && !state.origem.podeEditarRh)) return;
  const { origem, recurso } = state;
  const valores = coletarRascunho();
  const resposta = await fetch('/api/permissoes/vinculo', {
    method: 'PUT',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      tipo: origem.tipo,
      idAlvo: origem.id,
      recurso,
      ...valores
    })
  });
  const dados = await resposta.json().catch(() => ({}));
  if (!resposta.ok) throw new Error(dados.mensagem || 'Não foi possível salvar o vínculo.');

  const existente = obterVinculo(origem, recurso);
  const novo = { tipo: origem.tipo, idAlvo: origem.id, recurso, ...valores };
  if (existente) Object.assign(existente, novo);
  else state.vinculos.push(novo);
  if (state.origem === origem && state.recurso === recurso) state.rascunho = null;
  carregarPermissoesEfetivas();
  renderizarAlvos();
  renderizarTelas();
  renderizarEditor();
  mostrarMensagem('Permissão salva com sucesso.', 'sucesso');
  window.dispatchEvent(new CustomEvent('permissoes:atualizadas'));
}

async function removerVinculo() {
  if (state.delegacaoRh || !state.origem || !state.recurso || !obterVinculo(state.origem, state.recurso)) return;
  const { origem, recurso } = state;
  const resposta = await fetch('/api/permissoes/vinculo', {
    method: 'DELETE',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ tipo: origem.tipo, idAlvo: origem.id, recurso })
  });
  const dados = await resposta.json().catch(() => ({}));
  if (!resposta.ok) throw new Error(dados.mensagem || 'Não foi possível remover o vínculo.');
  state.vinculos = state.vinculos.filter(v => !(v.tipo === origem.tipo && Number(v.idAlvo) === Number(origem.id) && v.recurso === recurso));
  if (state.origem === origem && state.recurso === recurso) state.rascunho = null;
  carregarPermissoesEfetivas();
  renderizarAlvos();
  renderizarTelas();
  renderizarEditor();
  mostrarMensagem('Vínculo removido.', 'sucesso');
  window.dispatchEvent(new CustomEvent('permissoes:atualizadas'));
}

function obterLinhasDeVinculo(origem) {
  const configuradas = obterVinculosAplicaveis(origem);
  if (origem.tipo !== 'usuario') {
    return configuradas.map(({ recurso, tipo, visualizar }) => ({ recurso, tipo, estado: visualizar ? 'ativa' : 'bloqueada' }));
  }

  const linhas = new Map();
  for (const { recurso, tipo } of configuradas) {
    linhas.set(`${recurso}:${tipo}`, { recurso, tipo, estado: 'configurada' });
  }
  for (const [recurso, acesso] of Object.entries(state.efetivas || {})) {
    const tipo = acesso.origem;
    if (!['usuario', 'cargo', 'setor'].includes(tipo)) continue;
    const estado = acesso.acoes.includes('visualizar') ? 'ativa' : 'bloqueada';
    linhas.set(`${recurso}:${tipo}`, { recurso, tipo, estado });
    if (acesso.acoes.some(acao => acao !== 'visualizar')) {
      linhas.set(`${recurso}:usuario`, { recurso, tipo: 'usuario', estado: 'ativa' });
    }
  }
  return [...linhas.values()];
}

function desenharLinhas() {
  const layout = document.getElementById('permissoesLayout');
  const grupo = document.getElementById('permissoesLinhasGrupo');
  const lista = document.getElementById('permissoesListaAlvos');
  const telas = document.getElementById('permissoesTelas');
  if (!layout || !grupo || !lista || !telas) return;
  grupo.innerHTML = '';

  if (!state.origem) return;
  const origem = lista.querySelector(`[data-alvo-tipo="${state.origem.tipo}"][data-alvo-id="${state.origem.id}"]`);
  if (!origem) return;

  const base = layout.getBoundingClientRect();
  const limiteOrigem = lista.getBoundingClientRect();
  const limiteDestino = telas.getBoundingClientRect();
  const pontoOrigem = origem.getBoundingClientRect();
  const meioOrigem = pontoOrigem.top + pontoOrigem.height / 2;
  if (meioOrigem < limiteOrigem.top || meioOrigem > limiteOrigem.bottom) return;

  const deslocamento = { usuario: -5, cargo: 0, setor: 5 };
  const x1 = pontoOrigem.right - base.left;
  for (const { recurso, tipo, estado } of obterLinhasDeVinculo(state.origem)) {
    const tela = telas.querySelector(`[data-recurso="${CSS.escape(recurso)}"]`);
    if (!tela) continue;
    const destino = tela.getBoundingClientRect();
    const meioDestino = destino.top + destino.height / 2;
    if (meioDestino < limiteDestino.top || meioDestino > limiteDestino.bottom) continue;

    const x2 = destino.left - base.left;
    const y1 = meioOrigem - base.top + deslocamento[tipo];
    const y2 = meioDestino - base.top + deslocamento[tipo];
    const distancia = Math.max(26, (x2 - x1) * .48);
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('class', `permissoes-linha ${tipo} ${estado}`);
    path.setAttribute('d', `M ${x1} ${y1} C ${x1 + distancia} ${y1}, ${x2 - distancia} ${y2}, ${x2} ${y2}`);
    grupo.appendChild(path);
  }
}

function iniciarEventos() {
  const lista = document.getElementById('permissoesListaAlvos');
  const telas = document.getElementById('permissoesTelas');
  const layout = document.getElementById('permissoesLayout');

  lista?.addEventListener('click', event => {
    const item = event.target.closest('[data-alvo-tipo]');
    if (item) selecionarOrigem(item.dataset.alvoTipo, item.dataset.alvoId);
  });

  telas?.addEventListener('click', event => {
    const tela = event.target.closest('[data-recurso]');
    if (tela) selecionarRecurso(tela.dataset.recurso);
  });

  document.getElementById('permissoesBuscaAlvo')?.addEventListener('input', event => {
    state.busca = event.target.value.trim();
    renderizarAlvos();
  });

  document.getElementById('permissoesBuscaRecurso')?.addEventListener('input', event => {
    state.buscaRecurso = event.target.value.trim();
    renderizarTelas();
  });

  document.querySelectorAll('[data-filtro-alvo]').forEach(botao => {
    botao.addEventListener('click', () => {
      definirFiltroAlvos(botao.dataset.filtroAlvo);
      renderizarAlvos();
    });
  });

  document.getElementById('permissoesEditor')?.addEventListener('change', event => {
    if (event.target.matches('[data-permissao-acao]')) state.rascunho = coletarRascunho();
  });

  document.getElementById('permissoesEditor')?.addEventListener('click', async event => {
    if (event.target.closest('[data-abrir-origem-acesso]')) {
      abrirConfiguracaoOrigem();
      return;
    }
    const salvar = event.target.closest('#btnSalvarVinculo');
    const remover = event.target.closest('#btnRemoverVinculo');
    if (!salvar && !remover) return;
    try {
      if (salvar) await salvarVinculo();
      else if (remover) await removerVinculo();
    } catch (erro) {
      mostrarMensagem(erro.message, 'erro');
    }
  });

  document.getElementById('btnAtualizarPermissoes')?.addEventListener('click', async () => {
    try {
      await carregarConfiguracao();
      const origem = state.origem;
      state.origem = origem ? obterAlvos().find(alvo => alvo.tipo === origem.tipo && Number(alvo.id) === Number(origem.id)) || null : null;
      carregarPermissoesEfetivas();
      renderizarAlvos();
      renderizarTelas();
      renderizarEditor();
      mostrarMensagem('Permissões atualizadas.', 'sucesso');
    } catch (erro) {
      mostrarMensagem(erro.message, 'erro');
    }
  });

  window.addEventListener('resize', desenharLinhas);
  layout?.addEventListener('scroll', desenharLinhas, { passive: true });
  lista?.addEventListener('scroll', desenharLinhas, { passive: true });
  telas?.addEventListener('scroll', desenharLinhas, { passive: true });
}

export async function initPermissoes() {
  if (!document.getElementById('permissoesPage')) return;
  try {
    await carregarConfiguracao();
    renderizarAlvos();
    renderizarTelas();
    renderizarEditor();
    iniciarEventos();
    iniciarTourPermissoes();
  } catch (erro) {
    mostrarMensagem(erro.message, 'erro');
  }
}
