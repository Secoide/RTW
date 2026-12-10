import { podeAcaoProgramacao } from "../../state/role.js";

/**
 * Renderiza lista de colaboradores disponíveis em um container
 * @param {Array} colaboradores - lista vinda do service
 * @param {HTMLElement|string} container - elemento ou seletor CSS
 */
export function renderColaboradoresDisponiveis(colaboradores, container = ".p_colabsDisp ") {
  const colabDisp = typeof container === "string"
    ? document.querySelector(container)
    : container;

  if (!colabDisp) {
    console.warn("⚠️ Container de colaboradores não encontrado:", container);
    return;
  }

  const htmlColabs = colaboradores.map(colab => {
    const classeMotivo = colab.motivo?.toLowerCase() || "";
    const nome = colab.nome_formatado;
    const nomecompleto = colab.nome;
    const cargo = colab.funcao?.toLowerCase() || "";
    const idFunc = colab.idFunc;
    const aniver = colab.aniver;
    const faltaIndevidaPendente = Number(colab.falta_indevida_pendente) === 1;

    const display = classeMotivo === "" ? "visible;" : "hidden;";
    const iconeClass = "exame_" + colab.status_alerta;

    let horario = colab.horario_agendado; // exemplo: "2026-03-02 14:30:00"
    let somenteHora;
    if (horario) {
      somenteHora = horario.substring(11, 16);
    }

    let statusExame = "";
    switch (colab.status_alerta) {
      case "falta": statusExame = "Exames pendentes"; break;
      case "alerta": statusExame = "Um ou mais exames a vencer"; break;
      case "agendado": statusExame = `Exame agendado para este dia, às ${somenteHora}`; break;
      case "vencido": statusExame = "Um ou mais exames vencidos"; break;
      case "demissional": statusExame = "Desligado"; break;
      case "ok": statusExame = "Exames em dia"; break;
      default: statusExame = ""; break;
    }

    return `
      <div class="colaborador ${classeMotivo} ${aniver} areaRestrita"
           draggable="${podeAcaoProgramacao('editar')}"
           data-status="${classeMotivo}"
           data-falta-indevida-pendente="${faltaIndevidaPendente ? 1 : 0}"
           data-id="${idFunc}"
           data-nome="${nome}">
        <i class="${iconeClass} fa-solid fa-circle areaRestrita"
           title="${statusExame}"
           style="visibility: ${display}"></i>
        <p class="nome ${cargo} areaRestrita" title="${nomecompleto}">${nome}</p>
        <i class="bt_tirarColab fa-solid fa-x" data-programacao-acao="excluir"></i>
        <p class="ocupadoEmOS areaRestrita"></p>
      </div>
    `;
  }).join("");

  colabDisp.innerHTML = htmlColabs;
}

/**
 * Renderiza lista de OS com colaboradores em um container
 * @param {Array} ordens - lista vinda do service (cada item é 1 colaborador em uma OS)
 * @param {HTMLElement|string} container - elemento ou seletor CSS
 */
export function renderOSComColaboradores(ordens, container = ".painelDia", opcoes = {}) {
  const painel = typeof container === "string"
    ? document.querySelector(container)
    : container;
  const anexar = opcoes.append === true;

  if (!painel) {
    console.warn("⚠️ Container de OS não encontrado:", container);
    return;
  }

  if (!Array.isArray(ordens) || ordens.length === 0) {
    if (!anexar) {
      painel.innerHTML = "<p style='text-align:center; font-size:12px;'>Nenhuma OS disponível</p>";
    }
    return;
  }

  const idsExistentes = anexar
    ? new Set([...painel.querySelectorAll(".painel_OS .p_infoOS[data-os]")].map(el => String(el.dataset.os)))
    : new Set();

  // 🔹 Agrupa colaboradores por ID de OS
  const agrupadas = ordens.reduce((acc, colab) => {
    const id = colab?.id_OSs;
    if (idsExistentes.has(String(id))) return acc;
    if (!id) return acc;
    (acc[id] ||= []).push(colab);
    return acc;
  }, {});

  // 🔹 Gera o HTML das OS
  const htmlOS = Object.entries(agrupadas).map(([idOS, colabs]) => {
    const primeira = colabs[0] ?? {};
    const {
      descricao = "",
      nomeEmpresa: cliente = "",
      nomeCidade: cidade = "",
      nomeResp: responsavel = "",
      total_colaboradores: totalColab = 0,
      pta_alocada = 0,
      painel_eletrico_previsto = 0,
      status_OS = "Indefinido"
    } = primeira;

    const statusClass = status_OS.replace(/\s+/g, '').toLowerCase();
    const temPta = Number(pta_alocada) === 1;
    const temPainel = Number(painel_eletrico_previsto) === 1;
    const iconesComplementos = `
      <span class="p_complementosOS">
        ${temPta ? '<i class="fa-solid fa-arrow-down-up-across-line complementoOSIcone complementoOSIcone-pta" title="OS com PTA"></i>' : ''}
        ${temPainel ? '<i class="fa-solid fa-bolt complementoOSIcone complementoOSIcone-painel" title="OS com painel elétrico para montar/instalar"></i>' : ''}
      </span>
    `;

    // Cabeçalho da OS
    let html = `
      <div class="painel_OS">
        <div class="p_infoOS" data-os="${idOS}" data-cidade="${cidade}" data-resp="${responsavel}">
          <i title="${status_OS}" class="status_daOSnaOS ${statusClass} fa-solid fa-tag"></i>
          <p class="lbl_OS">${idOS}</p>
          <p class="lbl_descricaoOS" title="${descricao}">${descricao}</p>
          <p class="lbl_clienteOS" title="${cliente}">${cliente}</p>
        </div>
        <div class="p_colabs areaRestrita">
    `;

    // 🔹 Lista de colaboradores
    html += colabs
      .filter(c => c?.nome_formatado && c.nome_formatado.trim().length > 0)
      .map(colab => {
        const {
          nome_formatado: nome = "",
          nome: nomeCompleto = "",
          funcao: cargo = "",
          supervisor = "",
          idfuncionario: idFunc = "",
          aniver = "",
          idNaOS = "",
          status_alerta = "ok",
          status_integracao = "",
          falta_indevida_pendente = 0
        } = colab;

        const iconeClass = `exame_${status_alerta}`;
        const statusExameMap = {
          falta: "Exames pendentes",
          alerta: "Um ou mais exames a vencer",
          vencido: "Um ou mais exames vencidos",
          demissional: "Desligado",
          ok: "Exames em dia"
        };
        const statusExame = statusExameMap[status_alerta] || "Sem informação";

        return `
          <div class="colaborador ${aniver} areaRestrita ${supervisor} status-integracao-${(status_integracao || "").toString().toLowerCase()}"
               draggable="${podeAcaoProgramacao('editar')}"
               data-id="${idFunc}" data-nome="${nome}" data-idnaos="${idNaOS}"
               data-falta-indevida-pendente="${Number(falta_indevida_pendente) === 1 ? 1 : 0}">
            <i class="${iconeClass} fa-solid fa-circle areaRestrita" title="${statusExame}"></i>
            <p class="nome ${cargo} areaRestrita" title="${nomeCompleto}">${nome}</p>
            <i class="bt_tirarColab fa-solid fa-x areaRestrita" data-programacao-acao="excluir"></i>
            <p class="ocupadoEmOS areaRestrita"></p>
          </div>
        `;
      })
      .join("");

    // 🔹 Rodapé da OS
    html += `
        <div class="buscarColab">
          <input type="text" data-programacao-acao="editar" data-programacao-campo title="Alocar colaborador" placeholder="Buscar...">
        </div>
      </div>
      <div class="p_infoAcoes">
        <div class="p_totalColabs" title="Total de Colaboradores">
          <i class="fa-solid fa-people-group"></i>
          <p class="lbl_total">${totalColab}</p>
          ${iconesComplementos}
          <i class="bt_exportDados fa-solid fa-file-export" data-programacao-acao="exportar" title="Exportar dados dos colaboradores"></i>
        </div>

        <div class="p_statusOS">
          <div class="p_barraCronograma"></div>
        </div>

        <div class="p_btAcoes">
          <i class="bt_prioridade fa-solid fa-flag" data-programacao-acao="editar" title="Prioridade: Normal"></i>
          <i class="icone-olho fa-solid fa-eye" title="Mostrar/Esconder colaboradores"></i>
        </div>
      </div>
    </div>
    `;

    return html;
  }).join("");

  // 🔹 Botão de reativar OS
  const htmlReativarOS = `
    <div class="painel_OS os_semColab programacao-reativar-os">
      <div class="p_infoOS" style="height:25px; text-align:center;"> 
        <p class="lbl_mostrarOS" title="Reativar/Mostrar OS" 
           style="width:100%; font-size:12px; cursor:pointer;">
          <i class="fa-solid fa-code-pull-request"></i> Reativar / Mostrar OS
        </p>
      </div>
    </div>
  `;

  // 🔹 Insere tudo no painel
  if (anexar) {
    painel.querySelector(".programacao-carregar-mais-os")?.remove();
    painel.querySelector(".programacao-reativar-os")?.remove();
    painel.insertAdjacentHTML("beforeend", htmlOS + htmlReativarOS);
  } else {
    painel.innerHTML = htmlOS + htmlReativarOS;
  }
}



export function renderColoboradorEmOS(escopo = document, ocupacoes = null) {
  $(escopo).find('.painelDia').addBack('.painelDia').each(function () {
    const $painelDia = $(this);
    const dia = $painelDia.attr('data-dia');

    const $colabsBase = $painelDia.find('.painel_colaboradores .p_colabsDisp .colaborador');
    $colabsBase.find('.ocupadoEmOS').each(function () {
      const $colab = $(this);
      $colab.closest('.colaborador').removeClass('colaboradorEmOS');
      $colab.find('div').remove();
    });

    const ocupacoesDoPainel = Array.isArray(ocupacoes)
      ? ocupacoes
        .filter(item => !item.dataDia || item.dataDia === dia)
        .map(item => ({
          id: item.idfuncionario ?? item.idFunc ?? item.id,
          osID: item.osID ?? item.idOS ?? item.id_OSs,
          descricao: item.descricao || '',
          cliente: item.nomeEmpresa || item.empresa || ''
        }))
      : $painelDia.find('.painel_OS').map(function () {
        const $os = $(this);
        const osID = $os.find('.lbl_OS').text().trim();
        const descOS = $os.find('.lbl_descricaoOS').text();
        const cliente = $os.find('.lbl_clienteOS').text();

        return $os.find('.p_colabs .colaborador').map(function () {
          return {
            id: $(this).data('id'),
            osID,
            descricao: descOS,
            cliente
          };
        }).get();
      }).get().flat();

    ocupacoesDoPainel.forEach(({ id, osID, descricao, cliente }) => {
      if (id == null || osID == null) return;

      const $colabNaBase = $colabsBase.filter(function () {
        return $(this).data('id') == id;
      }).first();

      if ($colabNaBase.length === 0) return;

      const $ocupadoBox = $colabNaBase.find('.ocupadoEmOS');
      const $existing = $ocupadoBox.find('div').filter(function () {
        return $(this).text().trim() == osID;
      });

      const titulo = [descricao, cliente].filter(Boolean).join(' - ');
      if ($existing.length) {
        $existing.attr('title', titulo);
      } else {
        $('<div>', { title: titulo, text: String(osID) }).appendTo($ocupadoBox);
      }

      $colabNaBase.addClass('colaboradorEmOS');
    });
  });
}

export async function atualizarStatusDia(painelDia) {
  const $painelDia = $(painelDia);
  const diaPainel = $painelDia.attr('data-dia');

  $.get(`/api/os/status/${diaPainel}`, function (icon) {
    const hoje = new Date();
    hoje.setHours(0, 0, 0, 0); // zera a hora para garantir comparação só por dia

    const addDiv = $painelDia.find('.painelInfoDia .painel_iconeDia');
    addDiv.find('.iconeStatusDia').remove();

    let htmlStatus = '';
    const [ano, mes, dia] = diaPainel.split('-');
    const diaBanco = new Date(ano, mes - 1, dia); // agora respeita o horário local
    diaBanco.setHours(0, 0, 0, 0); // garante mesma base de comparação
    if (diaBanco < hoje) {
      htmlStatus = `
            <div class="iconeStatusDia" title="Programação bloqueada.">
                <i class="fa-solid fa-file-zipper"></i>
            </div>`;
      addDiv.append(htmlStatus);
      return false;
    }
    if (icon.length == 0) {
      htmlStatus =
        `<div class="iconeStatusDia" data-programacao-acao="finalizarDia" title="Programação não finalizada.">
                <i class="fa-solid fa-file-signature"></i>
            </div>`;
      addDiv.append(htmlStatus);
      return false;
    }
    const status = icon.find(item => Number(item.statuss) === 1) || icon[0];
    const statuss = Number(status.statuss);

    if (statuss === 1) {
      htmlStatus =
        `<div class="iconeStatusDia" data-programacao-acao="finalizarDia" title="Programação Liberada!">
                    <i class="fa-solid fa-file-circle-check"></i>
                </div>`;
    } else {
      htmlStatus =
        `<div class="iconeStatusDia" data-programacao-acao="finalizarDia" title="Programação não finalizada.">
                    <i class="fa-solid fa-file-signature"></i>
                </div>`;
    }

    addDiv.append(htmlStatus);
  }).fail(function () {
    console.error('Erro ao buscar status do dia:', diaPainel);
  });
}

export function atualizarIconeAnotacoes(painelDia) {
  const $painelDia = $(painelDia);
  const diaPainel = $painelDia.attr('data-dia');

  $.get(`/api/os/anotacoes/${diaPainel}`, function (dados) {
    
    const container = $painelDia.find('.painelInfoDia .painel_iconeDia');

    // remove apenas o ícone de anotação
    container.find('.iconeAnotacaoDia').remove();
    
    const qtd = dados.quantidade || 0;
    const anotacoes = dados.anotacoes || [];

    let htmlAnotacao = '';
    if (qtd > 0) {

      // tooltip com quebra de linha
      const tooltip = anotacoes.join('\n');

      htmlAnotacao = `
        <div class="iconeAnotacaoDia">
          <i class="fa-solid fa-note-sticky"></i>
          <span class="badgeAnotacao">${qtd}</span>
          <div class="preview-anotacoes"></div>
        </div>`;
    } else {
      htmlAnotacao = `
        <div class="iconeAnotacaoDia">
          <i class="fa-regular fa-note-sticky"></i>
          <div class="preview-anotacoes"></div>
        </div>`;
    }

    container.append(htmlAnotacao);

  }).fail(function () {
    console.error('Erro ao buscar anotações do dia:', diaPainel);
  });
}
