import { calcularQuantidadeFaltante, escapeHtml, highlightTextoSeguro } from "../material.utils.js";
import { materialState as state } from "../../state/material.state.js";

export function podeEditarItemLista(item) {
  const lista = state.listasOS.find(lista => String(lista.id) === String(item.id_lista || state.listaSelecionada));
  return lista?.status !== 'estoque' || Boolean(lista.responsavel_id &&
    String(lista.responsavel_id) === String(sessionStorage.getItem('id_usuario')));
}


export function getTbody() {
  return $("#tableMaterial tbody");
}

export function contarColunasVisiveis() {
  const colunas = document.querySelectorAll('#tableMaterial > thead > tr > th');
  return Array.from(colunas).filter(coluna => getComputedStyle(coluna).display !== 'none').length;
}

// 🔥 render principal
export async function renderTabela(lista) {
  const tbody = getTbody();
  const ocultarSeparados = $("#chkOcultarAtendidos").is(":checked:enabled");
  const ocultarComprados = $("#chkOcultarComprados").is(":checked:enabled");
  const listaVisivel = ocultarSeparados || ocultarComprados
    ? lista.filter(item => {
        const total = Number(item.quantidade);
        if (!(total > 0)) return true;
        if (ocultarSeparados && calcularQuantidadeFaltante(total, item.quantidade_separada) === 0) return false;
        if (!ocultarComprados) return true;
        const { comprado, atendido } = calcularSeparacaoItem(item, total);
        return comprado === 0 || !atendido;
      })
    : lista;
  tbody.empty();

  $("#emptyMaterial").toggle(!listaVisivel.length);

  if (!listaVisivel.length) {
    const todosOcultos = lista.length > 0;
    tbody.append(`
      <tr class="material-empty-row">
        <td colspan="${contarColunasVisiveis()}">
          <div class="material-empty-state">
            <i class="fa-solid fa-box-open"></i>
            <strong>${todosOcultos ? "Todos os materiais foram ocultados pelos filtros" : "Nenhum material nesta lista"}</strong>
            <span>${todosOcultos ? "Desmarque os filtros de ocultação para ver os materiais." : "Use o botão Novo Material para adicionar itens ao fluxo."}</span>
          </div>
        </td>
      </tr>
    `);
    reaplicarEstadoImagens();
    return;
  }

  listaVisivel.forEach(item => {
    tbody.append(renderLinha(item));
  });

  reaplicarEstadoImagens();
}

function reaplicarEstadoImagens() {
  const checkbox = $("#chkMostrarImagemMaterial");
  const valorSalvo = localStorage.getItem("mostrarImagemMaterial");
  const mostrar = checkbox.length
    ? checkbox.is(":checked")
    : valorSalvo === "true";

  $(".tb_imgMaterial").toggleClass("mostrar-imagens", mostrar);
}

// 🔥 render completo (SEU ORIGINAL ORGANIZADO)
export function renderLinha(item) {
  const podeEditar = podeEditarItemLista(item);
  const temSugestoes = Number(state.listaVariacoes.find(material => String(material.id) === String(item.id_variacao))?.tem_relacionados) > 0;
  
  const termoBusca = $("#searchMaterial").val();
  const fornecedorSelecionado = (item.fornecedor_nome || "").toUpperCase();
  const fornecedorReferencia = fornecedorSelecionado || "";
  const fornecedorMenor = item.fornecedor_menor_nome || "";
  const iconeFornecedor = fornecedorSelecionado || fornecedorMenor
    ? `<i class="fa-solid fa-pen-to-square"></i>`
    : `<i class="fa-solid fa-coins"></i>`;

  const total = Number(item.quantidade || 0);
  const menorPreco = Number(item.menor_valor || 0);
  const precoEscolhido = Number(item.valor_escolhido || 0);
  const valorOrcadoUnitario = Number(item.valor_orcamento_atual || 0);
  const valorOrcadoTotal = valorOrcadoUnitario * total;
  const ehMaterialLivre = Number(item.material_livre || 0) === 1 || (!item.id_variacao && item.material_livre_descricao);
  const permiteEspecificar = Number(item.permite_referencia_lista) === 1 &&
    (ehMaterialLivre || (item.id_variacao && (!item.codigo_catalogo?.trim() || !item.fabricante_catalogo?.trim())));
  const imgSrc = item.imagem 
        ? `${item.imagem}?v=${item.versao_foto || ""}` 
        : "/imagens/imagemmaterial.webp";
  const imagemMaterial = ehMaterialLivre
    ? `<span class="tb_imgMaterial material-livre-icone" title="Material específico sem cadastro">
        <i class="fa-solid fa-file-circle-question"></i>
      </span>`
    : `<img class="tb_imgMaterial" src="${escapeHtml(imgSrc)}"></img>`;

  return `
    <tr data-id="${item.id}" class="${ehMaterialLivre ? "material-livre-row" : ""}">
      <td class="col-id">${item.id}</td>
      <td>${escapeHtml(item.categoria || "-")}</td>
      <td class="col-material">
        <div class="material-cell-content">
          ${imagemMaterial}
          <div>
            <div> ${highlightTextoSeguro(item.nome || item.material_livre_descricao || "Material especifico", termoBusca)}</div>
            ${item.atributos
              ? `<div style="font-size: 11px; color: #aaa;">${escapeHtml(item.atributos)}</div>`
              : ehMaterialLivre
                ? `<div class="material-livre-label">Item específico da OS</div>`
              : ""
            }
        </div>
        </div>
      </td>

      <td>
        ${renderReferenciaLista("codigo", "Código", item, permiteEspecificar, highlightTextoSeguro(item.codigo, termoBusca))}
      </td>
      <td>${renderReferenciaLista("fabricante", "Fabricante", item, permiteEspecificar, escapeHtml(item.fabricante || "-"))}</td>
      <td>${total}</td>
      <td class="col-unidade">${escapeHtml(item.unidade || "-")}</td>
      <td class="col-observacao" title="${escapeHtml(item.observacao || "")}">
        ${escapeHtml(item.observacao || "-")}
      </td>
      <td class="col-orcado">
        ${valorOrcadoUnitario > 0
          ? `<span>${formatarMoeda(valorOrcadoUnitario)}</span><small>${formatarMoeda(valorOrcadoTotal)}</small>`
          : "-"
        }
      </td>

      <td class="col-separacao">${renderSeparacaoItem(item, total)}</td>

      <td class="col-fornecedor">
        <div class="fornecedor-box">
          <span class="fornecedor-nome">
            ${escapeHtml(fornecedorReferencia || "-")}
          </span>

          <button class="fornecedores" data-id="${item.id}" title="Cotar fornecedores">
            ${iconeFornecedor}
          </button>
        </div>
      </td>

      <td class="col-preco">${renderPrecoItem(precoEscolhido, menorPreco)}</td>

      <td class="col-total">${renderPrecoItem(precoEscolhido, menorPreco, total)}</td>

      <td class="col-oc">
        ${fornecedorSelecionado
          ? `<div class="material-oc-box">
              <input
                class="material-oc-input"
                data-id="${item.id}"
                value="${escapeHtml(item.oc || "")}"
                placeholder="N. OC"
              >
              <button class="material-oc-salvar" data-id="${item.id}" title="Salvar OC">
                <i class="fa-solid fa-floppy-disk"></i>
              </button>
            </div>`
          : `<span class="material-oc-vazio" title="Selecione um fornecedor para liberar a OC">-</span>`
        }
      </td>

      <td class="col-conferencia">${renderConferenciaItem(item)}</td>

      <td class="col-acoes">

        <button class="separar" data-id="${item.id}" title="Separar item">
          <i class="fa-solid fa-box"></i>
        </button>

        ${!ehMaterialLivre && temSugestoes ? '<button type="button" class="material-ver-sugestoes" title="Ver sugestões de materiais" aria-label="Ver sugestões de materiais"><i class="fa-solid fa-link" aria-hidden="true"></i></button>' : ''}
        ${podeEditar ? `<button data-id="${item.id}" data-action="editar" title="${permiteEspecificar ? "Editar código, fabricante, quantidade e observação" : "Editar quantidade e observação"}">
          <i class="fa-solid fa-pen"></i>
        </button>` : ''}

        ${podeEditar ? `<button data-id="${item.id}" data-action="apagar" title="Apagar">
          <i class="fa-solid fa-trash"></i>
        </button>` : ''}

      </td>
    </tr>
  `;
}

function renderPrecoItem(escolhido, menor, quantidade = 1) {
  const principal = escolhido > 0 ? escolhido : menor;
  if (!(principal > 0)) return "-";

  let nota = "";
  if (menor > 0) {
    if (!(escolhido > 0)) {
      nota = '<small class="material-preco-nota">menor cotado</small>';
    } else if (escolhido > menor) {
      nota = `<small class="material-preco-nota">menor: <strong>${formatarMoeda(menor * quantidade)}</strong></small>`;
    } else {
      nota = '<small class="material-preco-nota"><strong>menor preço</strong></small>';
    }
  }

  return `<span class="material-preco-valor">${formatarMoeda(principal * quantidade)}</span>${nota}`;
}

const formatoQuantidadeSeparacao = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 6 });

function calcularSeparacaoItem(item, total) {
  const separado = Math.max(0, Number(item.quantidade_separada) || 0);
  const comprado = Math.max(0, Number(item.quantidade_comprada) || 0);
  const faltante = calcularQuantidadeFaltante(total, separado + comprado);
  return {separado, comprado, faltante, atendido: total > 0 && faltante === 0};
}

function renderSeparacaoItem(item, total) {
  if (!(total > 0)) return "-";

  const {separado, comprado, faltante, atendido} = calcularSeparacaoItem(item, total);
  const percSeparado = Math.min(100, (separado / total) * 100);
  const percComprado = Math.min(100 - percSeparado, (comprado / total) * 100);
  const percentual = Math.min(99, Math.round(percSeparado + percComprado));
  const quantidade = valor => formatoQuantidadeSeparacao.format(valor);
  const resumo = atendido
    ? '<strong class="material-separacao-atendido"><i class="fa-solid fa-check" aria-hidden="true"></i> Atendido</strong>'
    : `<strong>${percentual}%</strong> · falta ${quantidade(faltante)}`;
  const detalhes = `Separado: ${quantidade(separado)}\nComprado: ${quantidade(comprado)}\nFaltante: ${quantidade(faltante)}\nTotal: ${quantidade(total)}`;

  return `
    <div class="material-separacao-resumo" title="${escapeHtml(detalhes)}">
      <div class="material-separacao-barra" aria-hidden="true">
        <span class="material-separacao-estoque" style="width: ${percSeparado}%"></span>
        <span class="material-separacao-compra" style="width: ${percComprado}%"></span>
      </div>
      <small>${resumo}</small>
    </div>`;
}

const formatoQuantidadeConferencia = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });

function renderConferenciaItem(item) {
  switch (item.conferencia_status) {
    case 'ok':
      return '<span class="material-conferencia-resultado is-ok" role="img" title="Conferido" aria-label="Conferido"><i class="fa-solid fa-check" aria-hidden="true"></i></span>';
    case 'faltando': {
      const quantidade = Number(item.conferencia_faltando);
      const total = Number.isFinite(quantidade) && quantidade > 0 ? formatoQuantidadeConferencia.format(quantidade) : '';
      const rotulo = total ? `Quantidade faltando: ${total}` : 'Material faltando';
      return `<span class="material-conferencia-resultado is-faltando" role="img" title="${rotulo}" aria-label="${rotulo}"><i class="fa-solid fa-circle-exclamation" aria-hidden="true"></i>${total}</span>`;
    }
    case 'nao_encontrado':
      return '<span class="material-conferencia-resultado is-nao-encontrado" role="img" title="Não encontrado" aria-label="Não encontrado"><i class="fa-solid fa-xmark" aria-hidden="true"></i></span>';
    default:
      return '';
  }
}

function renderReferenciaLista(campo, rotulo, item, permiteEspecificar, texto) {
  if (!permiteEspecificar) return texto;
  const valorCatalogo = item[campo + "_catalogo"]?.trim();
  return `
    <span data-referencia-texto="${campo}">${texto}</span>
    <input type="text" size="1" class="material-referencia-input" data-field="${campo}_lista"
      aria-label="${rotulo}" value="${escapeHtml(valorCatalogo || item[campo] || "")}" maxlength="180"
      ${valorCatalogo ? 'readonly title="Definido no catálogo"' : ""} hidden>`;
}

function formatarMoeda(valor) {
  return Number(valor || 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL"
  });
}


