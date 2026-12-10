import { calcularQuantidadeFaltante } from "../material.utils.js";

const ESTAGIOS = [
  { chave: "orcamento", titulo: "Orçamento", icone: "calculator", acao: "Enviar para Engenharia" },
  { chave: "engenharia", titulo: "Engenharia", icone: "compass-drafting", acao: "Enviar para Estoque" },
  { chave: "estoque", titulo: "Estoque", icone: "warehouse", acao: "Enviar para Compras" },
  { chave: "compras", titulo: "Compras", icone: "cart-shopping", acao: "Finalizar" },
  { chave: "finalizado", titulo: "Finalizado", icone: "circle-check" }
];

const formatoQuantidadeKanban = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 6 });

export function renderAtalhosSetorMaterial(resumo) {
  const $wrap = $("#materialAtalhosSetor");
  if (!$wrap.length) return;

  const listas = Array.isArray(resumo?.listas) ? resumo.listas : [];
  const estagios = Array.isArray(resumo?.estagios) ? resumo.estagios : [];

  if (!listas.length || !estagios.length) {
    $wrap.prop("hidden", true).empty();
    return;
  }

  const titulo = estagios.length > 1
    ? estagios.map(getTituloEstagio).join(" / ")
    : getTituloEstagio(estagios[0]);

  const itens = listas.map(item => {
    const descricao = item.os_descricao || item.cliente_nome || "Lista de materiais";
    const statusResumo = montarResumoEstagiosOS(item);
    const progresso = calcularProgressoAtalhoSetor(item);
    const barraProgresso = progresso
      ? `<i class="material-atalho-progresso ${progresso.tipo}" style="width:${progresso.percentual}%; height:100%;"></i>`
      : "";

    return `
      <button type="button" class="material-atalho-os ${progresso ? `tem-progresso is-${progresso.tipo}` : ""}" data-os="${escapeHtml(item.id_os)}" title="${escapeHtml(descricao)}">
        ${barraProgresso}
        <span>OS ${escapeHtml(item.id_os)}</span>
        <small>${escapeHtml(statusResumo || "Pendente")}</small>
      </button>
    `;
  }).join("");

  $wrap
    .prop("hidden", false)
    .html(`
      <div class="material-atalhos-head" title="${escapeHtml(titulo)}">
        <span>Pendências</span>
      </div>
      <div class="material-atalhos-lista">
        ${itens}
      </div>
    `);
}

function calcularProgressoAtalhoSetor(item) {
  const registros = String(item.progresso_listas || "")
    .split(",")
    .map(registro => {
      const [status, separacao, compra] = registro.split(":");
      return {
        status,
        separacao: Number(separacao || 0),
        compra: Number(compra || 0)
      };
    })
    .filter(registro => registro.status);

  const compras = registros.filter(registro => registro.status === "compras");
  if (compras.length) {
    return {
      tipo: "compras",
      percentual: mediaPercentual(compras.map(registro => registro.compra))
    };
  }

  const estoque = registros.filter(registro => registro.status === "estoque");
  if (estoque.length) {
    return {
      tipo: "estoque",
      percentual: mediaPercentual(estoque.map(registro => registro.separacao))
    };
  }

  return null;
}

function mediaPercentual(valores) {
  if (!valores.length) return 0;

  const media = valores.reduce((total, valor) => total + valor, 0) / valores.length;
  return Math.max(0, Math.min(100, Math.round(media)));
}

function montarResumoEstagiosOS(item) {
  const origem = String(item.estagios_listas || item.estagios_os || item.status || "")
    .split(",")
    .map(status => status.trim())
    .filter(Boolean);

  if (!origem.length) return "";

  const contagem = origem.reduce((acc, status) => {
    acc[status] = (acc[status] || 0) + 1;
    return acc;
  }, {});

  return ESTAGIOS
    .filter(estagio => contagem[estagio.chave])
    .map(estagio => {
      const total = contagem[estagio.chave];
      return `${estagio.titulo}${total > 1 ? ` (x${total})` : ""}`;
    })
    .join(" / ");
}

export function renderKanbanMateriais(listas, idOS) {
  const $kanban = $("#materialKanbanView");

  if (!idOS) {
    $kanban.html(`
      <div class="material-kanban-empty">
        Selecione uma OS para visualizar o fluxo das listas de materiais.
      </div>
    `);
    return;
  }

  const listaNormalizada = (listas || []).map(normalizarLista);

  const colunas = ESTAGIOS.map((estagio, indice) => {
    const listasEstagio = listaNormalizada.filter(lista => lista.status === estagio.chave);
    const cards = listasEstagio.length
      ? listasEstagio.map(lista => renderCardLista(lista, idOS, estagio)).join("")
      : `<div class="material-kanban-placeholder">
          <i class="fa-solid fa-inbox" aria-hidden="true"></i>
          <span>Nenhuma lista nesta etapa</span>
        </div>`;

    return `
      <section class="material-kanban-coluna" data-estagio="${estagio.chave}" aria-labelledby="materialEtapa-${estagio.chave}">
        <div class="material-kanban-coluna-head">
          <i class="material-kanban-etapa-icone fa-solid fa-${estagio.icone}" aria-hidden="true"></i>
          <div class="material-kanban-etapa-nome">
            <small>Etapa ${indice + 1}</small>
            <h3 id="materialEtapa-${estagio.chave}">${estagio.titulo}</h3>
          </div>
          <b aria-label="${listasEstagio.length} ${listasEstagio.length === 1 ? "lista" : "listas"}">${listasEstagio.length}</b>
        </div>
        <div class="material-kanban-coluna-body">
          ${cards}
        </div>
      </section>
    `;
  }).join("");

  $kanban.html(`
    <div class="material-kanban-header">
      <div>
        <strong>Fluxo de materiais · OS ${escapeHtml(idOS)}</strong>
        <span>${listaNormalizada.length} lista(s)</span>
      </div>
      <div class="material-kanban-actions">
        <button id="btnNovaListaMaterial" class="bt_padrao bt_cad">
          <i class="fa-solid fa-plus"></i> Nova lista
        </button>
      </div>
    </div>
    <div class="material-kanban-board">
      ${colunas}
    </div>
  `);
}

export function aplicarModoMaterial(modo) {
  const isDetalhe = modo === "detalhe";

  $("#listaMaterial")
    .toggleClass("material-detalhe-mode", isDetalhe)
    .toggleClass("material-kanban-mode", !isDetalhe);

  $("#materialKanbanView").prop("hidden", isDetalhe);
  $("#materialDetalheView").prop("hidden", !isDetalhe);
  $(".material-detalhe-action").toggle(isDetalhe);
}

export function calcularResumoMateriais(lista) {
  return calcularResumo(lista || []);
}

export function getTituloEstagio(status) {
  return ESTAGIOS.find(estagio => estagio.chave === status)?.titulo || "Orcamento";
}

function renderCardLista(lista, idOS, estagio) {
  const podeVoltar = lista.status !== "orcamento";
  const podeAlterar = lista.pode_mudar_estagio === true;
  const bloqueioCriador = lista.pode_gerenciar === true ? "" : "disabled";
  const prazoClass = getPrazoClass(lista);
  const prazoLabel = lista.sem_prazo ? "Sem prazo" : formatarDataCurta(lista.prazo);
  const diasNaEtapa = `${lista.dias_no_estagio} ${lista.dias_no_estagio === 1 ? "dia" : "dias"} na etapa`;
  const responsavel = escapeHtml(lista.responsavel_nome || "Sem responsável");
  const conferencia = lista.conferencia_concluida_em ? 'Conferido'
    : lista.conferencia_solicitada_em ? 'Aguardando conferência' : 'Não conferido';
  const iconeConferencia = lista.conferencia_concluida_em ? 'clipboard-check'
    : lista.conferencia_solicitada_em ? 'hourglass-half' : 'clipboard';
  const podeSolicitarConferencia = lista.status === 'finalizado' && lista.pode_gerenciar === true && lista.itens > 0 &&
    (!lista.conferencia_solicitada_em || lista.conferencia_concluida_em);
  const tituloSolicitacao = lista.conferencia_concluida_em ? 'Solicitar nova conferência' : 'Solicitar conferência';

  return `
    <article class="material-lista-card ${prazoClass}" data-os="${escapeHtml(idOS)}" data-lista="${lista.id}" data-estagio="${lista.status}">
      <button type="button" class="material-lista-open" title="Abrir lista completa">
        <span class="material-lista-card-layout">
          <span class="material-lista-card-top">
            <span class="material-lista-card-tags">
              <span class="prioridade-${escapeHtml(lista.prioridade)}">
                <i class="fa-solid fa-${lista.prioridade === 'urgente' ? 'flag' : 'minus'}" aria-hidden="true"></i>
                ${escapeHtml(formatarPrioridade(lista.prioridade))}
              </span>
              ${lista.status === 'finalizado' ? `
                <span class="material-lista-conferencia-status${lista.conferencia_concluida_em ? ' is-conferido' : ''}">
                  <i class="fa-solid fa-${iconeConferencia}" aria-hidden="true"></i> ${conferencia}
                </span>` : ''}
            </span>
            <small class="material-lista-card-id">#${lista.id}</small>
          </span>

          <span class="material-lista-card-nome">
            <strong>${escapeHtml(lista.titulo)}</strong>
            ${lista.descricao ? `<small>${escapeHtml(lista.descricao)}</small>` : ""}
          </span>

          ${lista.observacao_rapida ? `
            <span class="material-lista-card-nota">
              <i class="fa-solid fa-note-sticky" aria-hidden="true"></i>
              <span>${escapeHtml(lista.observacao_rapida)}</span>
            </span>
          ` : ""}

          <span class="material-lista-card-contagem">
            <span><b>${formatoQuantidadeKanban.format(lista.itens)}</b>Itens</span>
            <span><b>${formatoQuantidadeKanban.format(lista.quantidade)}</b>Qtd.</span>
            <span><b>${formatoQuantidadeKanban.format(lista.separada)}</b>Separado</span>
            <span><b>${formatoQuantidadeKanban.format(lista.comprada)}</b>Comprado</span>
            <span${lista.faltante > 0 ? ' class="material-lista-faltante"' : ''}><b>${formatoQuantidadeKanban.format(lista.faltante)}</b>Faltante</span>
          </span>

          <span class="material-lista-card-progressos">
            ${renderProgressoLista("Separação", lista.percentualSeparacao, "separacao")}
            ${renderProgressoLista("Compra", lista.percentualCompra, "compra")}
          </span>

          <span class="material-lista-card-meta">
            <span class="material-lista-card-responsavel" title="${responsavel}">
              <i class="fa-solid fa-user" aria-hidden="true"></i><span>${responsavel}</span>
            </span>
            <span><i class="fa-solid fa-calendar-days" aria-hidden="true"></i>${escapeHtml(prazoLabel)}</span>
            <span class="material-lista-card-dias"><i class="fa-solid fa-clock" aria-hidden="true"></i>${diasNaEtapa}</span>
          </span>
        </span>
      </button>

      <div class="material-lista-card-etapa-acoes">
        ${podeVoltar ? `
          <button type="button" class="material-lista-voltar" data-id="${lista.id}" title="Voltar para a etapa anterior" aria-label="Voltar para a etapa anterior" ${podeAlterar ? "" : "disabled"}>
            <i class="fa-solid fa-arrow-left" aria-hidden="true"></i>
          </button>
        ` : ""}
        ${estagio.acao ? `
          <button type="button" class="material-lista-avancar" data-id="${lista.id}" ${podeAlterar ? "" : "disabled"}>
            ${estagio.acao} <i class="fa-solid fa-arrow-right" aria-hidden="true"></i>
          </button>
        ` : ""}
        ${podeSolicitarConferencia ? `
          <button type="button" class="material-lista-conferir" data-id="${lista.id}">
            <i class="fa-solid fa-clipboard-list" aria-hidden="true"></i> ${tituloSolicitacao}
          </button>` : ''}
      </div>

      <div class="material-lista-card-actions">
        <button type="button" class="material-lista-historico" data-id="${lista.id}" title="Ver histórico" aria-label="Ver histórico">
          <i class="fa-solid fa-clock-rotate-left" aria-hidden="true"></i>
        </button>
        <button type="button" class="material-lista-editar" data-id="${lista.id}" ${bloqueioCriador} title="Editar lista" aria-label="Editar lista">
          <i class="fa-solid fa-pen" aria-hidden="true"></i>
        </button>
        <button type="button" class="material-lista-duplicar" data-id="${lista.id}" ${bloqueioCriador} title="Duplicar lista" aria-label="Duplicar lista">
          <i class="fa-solid fa-copy" aria-hidden="true"></i>
        </button>
        <button type="button" class="material-lista-mover-os" data-id="${lista.id}" ${bloqueioCriador} title="Copiar ou transferir para outra OS" aria-label="Copiar ou transferir para outra OS">
          <i class="fa-solid fa-arrow-right-arrow-left" aria-hidden="true"></i>
        </button>
        <button type="button" class="material-lista-exportar-json" data-id="${lista.id}" ${bloqueioCriador} title="Exportar lista em JSON" aria-label="Exportar lista em JSON">
          <i class="fa-solid fa-file-arrow-down" aria-hidden="true"></i>
        </button>
        <button type="button" class="material-lista-excluir" data-id="${lista.id}" ${bloqueioCriador} title="Excluir lista" aria-label="Excluir lista">
          <i class="fa-solid fa-trash" aria-hidden="true"></i>
        </button>
      </div>
    </article>
  `;
}

function renderProgressoLista(rotulo, percentual, tipo) {
  const progresso = Math.round(Math.min(100, Math.max(0, percentual)));
  return `<span class="material-lista-card-progresso-item is-${tipo}">
    <span class="material-lista-card-progresso-head"><span>${rotulo}</span><b>${progresso}%</b></span>
    <span class="material-lista-card-progresso" aria-hidden="true"><span style="width:${progresso}%"></span></span>
  </span>`;
}

function normalizarLista(lista) {
  const quantidade = Number(lista.quantidade || 0);
  const comprada = Number(lista.comprada || 0);
  const separada = Number(lista.separada || 0);
  const itens = Number(lista.itens || 0);
  const itensComprados = Number(lista.itens_comprados || 0);
  const itensSeparados = Number(lista.itens_separados || 0);
  const faltante = calcularQuantidadeFaltante(quantidade, comprada + separada);

  return {
    ...lista,
    id: Number(lista.id),
    titulo: lista.titulo || `Lista #${lista.id}`,
    status: lista.status || "orcamento",
    observacao_rapida: lista.observacao_rapida || "",
    responsavel_id: lista.responsavel_id || null,
    responsavel_nome: lista.responsavel_nome || "",
    prioridade: lista.prioridade || "normal",
    prazo: lista.prazo || null,
    sem_prazo: Number(lista.sem_prazo || 0) === 1,
    criado_em: lista.criado_em || null,
    atualizado_em: lista.atualizado_em || null,
    status_atualizado_em: lista.status_atualizado_em || null,
    dias_no_estagio: Number(lista.dias_no_estagio || 0),
    itens,
    itens_comprados: itensComprados,
    itens_separados: itensSeparados,
    quantidade,
    comprada,
    separada,
    faltante,
    percentualCompra: itens ? (itensComprados / itens) * 100 : 0,
    percentualSeparacao: itens ? (itensSeparados / itens) * 100 : 0
  };
}

function getPrazoClass(lista) {
  if (lista.sem_prazo || !lista.prazo) return "is-sem-prazo";

  const hoje = normalizarData(new Date());
  const prazo = normalizarData(new Date(lista.prazo));
  if (!prazo) return "is-sem-prazo";

  const inicio = normalizarData(new Date(lista.status_atualizado_em || lista.criado_em || lista.atualizado_em || hoje));
  const diasTotais = Math.max(1, diferencaDias(inicio || hoje, prazo));
  const diasRestantes = diferencaDias(hoje, prazo);
  const diasUsados = Math.max(0, diasTotais - diasRestantes);
  const percentualUsado = Math.min(100, Math.max(0, (diasUsados / diasTotais) * 100));

  if (diasRestantes < 0) return "is-atrasada";
  if (percentualUsado >= 85) return "is-prazo-critico";
  if (percentualUsado >= 65) return "is-atencao";
  if (percentualUsado >= 35) return "is-prazo-andamento";
  return "is-prazo-ok";
}

function normalizarData(data) {
  if (!(data instanceof Date) || Number.isNaN(data.getTime())) return null;
  return new Date(data.getFullYear(), data.getMonth(), data.getDate());
}

function diferencaDias(inicio, fim) {
  const msDia = 24 * 60 * 60 * 1000;
  return Math.ceil((fim.getTime() - inicio.getTime()) / msDia);
}

function formatarPrioridade(valor) {
  const map = {
    baixa: "Baixa",
    normal: "Normal",
    alta: "Alta",
    urgente: "Urgente"
  };

  return map[valor] || "Normal";
}

function formatarDataCurta(valor) {
  if (!valor) return "Sem prazo";

  const data = new Date(valor);
  if (Number.isNaN(data.getTime())) return "Sem prazo";

  return data.toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "2-digit"
  });
}

function calcularResumo(lista) {
  const resumo = {
    itens: lista.length,
    quantidade: 0,
    comprada: 0,
    separada: 0,
    faltante: 0,
    percentualCompra: 0,
    percentualSeparacao: 0,
    status: "Sem materiais"
  };

  lista.forEach(item => {
    const quantidade = Number(item.quantidade || 0);
    const comprada = Number(item.quantidade_comprada || 0);
    const separada = Number(item.quantidade_separada || 0);
    const saldoEstoque = Math.max(0, quantidade - comprada);

    resumo.quantidade += quantidade;
    resumo.comprada += comprada;
    resumo.separada += separada;

    if (quantidade > 0 && comprada >= quantidade) {
      resumo.percentualCompra += 1;
    }

    if (quantidade > 0 && (comprada >= quantidade || separada >= saldoEstoque)) {
      resumo.percentualSeparacao += 1;
    }
  });

  resumo.faltante = Math.max(0, resumo.quantidade - resumo.comprada - resumo.separada);
  resumo.percentualCompra = resumo.itens ? (resumo.percentualCompra / resumo.itens) * 100 : 0;
  resumo.percentualSeparacao = resumo.itens ? (resumo.percentualSeparacao / resumo.itens) * 100 : 0;

  if (resumo.quantidade > 0 && resumo.faltante === 0) resumo.status = "Finalizado";
  else if (resumo.comprada > 0) resumo.status = "Em compras";
  else if (resumo.separada > 0) resumo.status = "Em estoque";
  else if (resumo.itens > 0) resumo.status = "Em andamento";

  return resumo;
}

function escapeHtml(valor) {
  return String(valor ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}
