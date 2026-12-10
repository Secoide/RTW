import { initDateChangeHandler } from "../events/change/handle-date-change.js";
import { initColaboradoresDragDrop } from "../events/dragdrop/handle-colaboradores-dragdrop.js";
import { initColaboradoresSearch } from "../events/search/handle-colaboradores-search.js";
import { initRemoverColaboradorClick } from "../events/click/handle-remover-colaborador.js";
import { initPesquisarOS } from "../events/controls/handle-pesquisar-os.js";
import { initProgramacaoTopbar } from "../events/controls/handle-programacao-topbar.js";
import { initAbrirOSClick } from "../events/click/handle-abrir-os.js";
import { getSocket } from "../services/sockets/socket-service.js";
import { podeAcaoProgramacao, recarregarPermissoesDinamicas } from "../state/role.js";

import { initColaboradoresTransferencia } from "../events/transferencia/handle-colaboradores-transferencia.js";
import { initFiltros } from "../events/click/handle-filtros-os.js";
import { get_dadosColab } from "../services/api/colaboradores-api.js";
import { initExportarDados } from "../events/click/handle-exportar-dados.js";
import { carregarOSComColaboradores } from "../services/api/programacao-service.js";
import "../events/click/handle-status-dia.js";
import { atualizarProgramacao, criarDataLocalProgramacao, formatarDataLocalProgramacao } from "../events/change/handle-date-change.js";

const Toast = Swal.mixin({
        toast: true,
        position: "top-end",
        showConfirmButton: false,
        timer: 3000,
        timerProgressBar: true,
        didOpen: (toast) => {
            toast.onmouseenter = Swal.stopTimer;
            toast.onmouseleave = Swal.resumeTimer;
        }
    });

let listenersSessaoRegistrados = false;

function limparResiduosProgramacao() {
  $(".sugestoes, .overlay-transferencia").remove();
  $(".colaborador").removeClass("selecionado salvando").removeAttr("data-loading");
  $(".painelDia").removeClass("bloqueado");
  $(".p_colabs").removeClass("destino-highlight destino-validado aberta-por-hover");
  $(".bt_transferirColabs").removeClass("fa-check-to-slot").addClass("fa-arrows-turn-right");
  window.modoTransferencia = false;
  window.transferenciaColabs = [];
}

function registrarListenersSessaoProgramacao() {
  if (listenersSessaoRegistrados) return;
  listenersSessaoRegistrados = true;

  document.addEventListener("auth:session-expired", () => {
    Swal.fire({
      icon: "warning",
      title: "Sessao expirada",
      text: "Entre novamente para continuar alterando a programacao.",
      confirmButtonText: "Ir para login"
    }).then(() => {
      window.location.href = "/login";
    });
  });

  document.addEventListener("ws:action-failed", (ev) => {
    const precisaSincronizar = ev.detail?.precisaSincronizar === true;
    const semPermissao = ev.detail?.codigo === 'SEM_PERMISSAO';
    if (semPermissao) recarregarPermissoesDinamicas();

    Swal.fire({
      icon: "error",
      title: "Alteração não salva",
      text: precisaSincronizar && !semPermissao
        ? "A programação estava diferente do banco de dados. A tela foi sincronizada novamente. Se o erro continuar, recarregue a página."
        : (ev.detail?.mensagem || "Não foi possível salvar a alteração."),
      showCancelButton: precisaSincronizar,
      confirmButtonText: precisaSincronizar ? "OK, entendi" : "OK",
      cancelButtonText: "Recarregar página"
    }).then((result) => {
      if (precisaSincronizar && result.dismiss === Swal.DismissReason.cancel) {
        location.reload();
      }
    });
  });
}

export async function initProgramacao() {
  try {
    const seletor = document.getElementById("seletor_data");
    await recarregarPermissoesDinamicas();
    if (!seletor?.isConnected || !podeAcaoProgramacao('visualizar')) return;

    registrarListenersSessaoProgramacao();
    limparResiduosProgramacao();

    const socket = getSocket(); // 🔗 cria ou retorna o mesmo socket
    initDateChangeHandler();
    const hoje = formatarDataLocalProgramacao(new Date());

    if (seletor) {
      seletor.value = "";
      seletor.value = hoje;
      seletor.dispatchEvent(new Event("change", { bubbles: true }));
    } else {
      console.warn("⚠️ Não encontrei #seletor_data no DOM");
    }


    // inicializa drag & drop de colaboradores
    initColaboradoresDragDrop();
    initColaboradoresSearch(socket);
    initRemoverColaboradorClick();
    initPesquisarOS();
    initProgramacaoTopbar();
    initAbrirOSClick();
    initColaboradoresTransferencia(socket);
    initFiltros();
    initExportarDados();

  } catch (err) {
    console.error("❌ Erro ao inicializar programação:", err);
  }

  $(document).off("click.programacaoInit", "#bt_atualizarProgramacao");
  $(document).on("click.programacaoInit", "#bt_atualizarProgramacao", async function () {
    await recarregarPermissoesDinamicas();
    if (!this.isConnected || !podeAcaoProgramacao('visualizar')) return;
    const dataSelecionada = criarDataLocalProgramacao($("#seletor_data").val());
    atualizarProgramacao(dataSelecionada);
  });

  $(document).off("click.programacaoPaginacao", ".programacao-carregar-mais-os");
  $(document).on("click.programacaoPaginacao", ".programacao-carregar-mais-os", async function () {
    const $btn = $(this);
    const painelDia = $btn.closest(".painelDia")[0];
    $btn.prop("disabled", true).addClass("carregando");
    try {
      await carregarOSComColaboradores(painelDia, { append: true });
    } finally {
      $btn.prop("disabled", false).removeClass("carregando");
    }
  });


  $(document).off("click.programacaoAnotacoes");
  $(document).on("click.programacaoAnotacoes", function (ev) {

    // Abrir modal novo aviso
    if (ev.target.id === "btnAdicionarAnotacao") {
      if (!podeAcaoProgramacao('editar')) return;

      const texto = $('#anotacaoTexto').val().trim();

      if (!texto) return;

      const icone =
        $('#iconeAnotacao .ativo').data('icone') || '📝';

      const html = `
        <div class="item-anotacao">

            <div class="anotacao-info">
                <span class="anotacao-icone">${icone}</span>

                <span class="anotacao-texto">
                    ${texto}
                </span>
            </div>

            <button class="btn-remover-anotacao" data-programacao-acao="editar">
                ✖
            </button>

        </div>
    `;

      $('.lista-anotacoes').append(html);

      $('#anotacaoTexto').val('');
      salvarAnotacoesDia();  
    }

    if (ev.target.classList.contains('btn-remover-anotacao')) {
      if (!podeAcaoProgramacao('editar')) return;
      ev.target.closest('.item-anotacao').remove();
      salvarAnotacoesDia();
    }


    // Cancelar modal
    if (ev.target.id === "btnCancelarAnotacoes") {
      document.getElementById("modalAnotacao").style.display = "none";
      return;
    }

  });


  // =======================================================
  // SELEÇÃO DE ÍCONES
  // =======================================================
  $(document).off("click.programacaoIconeAnotacao", "#iconeAnotacao span");
  $(document).on("click.programacaoIconeAnotacao", "#iconeAnotacao span", function () {
    document.querySelectorAll("#iconeAnotacao span").forEach(s => s.classList.remove("ativo"));
    this.classList.add("ativo");
  });

  async function salvarAnotacoesDia() {

    const dataDia =
        $('#datadiaAnot').val();

    const anotacoes = [];
    const icones = [];

    $('.item-anotacao').each(function () {

        const texto =
            $(this)
                .find('.anotacao-texto')
                .text()
                .trim();

        const icone =
            $(this)
                .find('.anotacao-icone')
                .text()
                .trim();

        if (texto) {

            anotacoes.push(
                `"${texto}"`
            );

            icones.push(
                `"${icone}"`
            );
        }
    });

    const anotacoesFormatadas =
        `{${anotacoes.join(';')}}`;

    const iconesFormatados =
        `{${icones.join(';')}}`;
    try {

        await $.ajax({

            url:
                '/api/os/anotacoes/salvar',

            method: 'POST',

            contentType:
                'application/json',

            data: JSON.stringify({

                datadia: dataDia,

                anotacoes:
                    anotacoesFormatadas,

                icone:
                    iconesFormatados
            })
        });
        Toast.fire({
                    icon: "success",
                    theme: 'dark',
                    title: "Anotações salvas"
                });
        const dataSelecionada = criarDataLocalProgramacao($("#seletor_data").val());
    atualizarProgramacao(dataSelecionada);

    } catch (err) {

        console.error(err);
        Toast.fire({
                    icon: "error",
                    theme: 'dark',
                    title: "Falha ao salvar anotações."
                });
    }
}

}

