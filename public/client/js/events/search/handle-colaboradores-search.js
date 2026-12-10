// /public/client/js/events/search/handle-colaboradores-search.js
import { removerAcentos } from "../../utils/formatters/text-formatter.js";
import { alocarColaboradores } from "../../services/sockets/colaboradores-socket-service.js";

// Estado interno
let OS_FOCUS = null;
let indiceSelecionado2 = -1;
import { podeAcaoProgramacao } from "../../state/role.js";

const FILTROS_ATALHO_COLAB = {
    "#": "lider",
    "$": "terceiro"
};

/**
 * Fecha sugestões visíveis e reseta índice
 */
function fecharSugestoes($input) {
    const $local = $input.closest(".buscarColab").find(".sugestoes");
    if ($local.length) $local.remove();
    $(".sugestoes:visible").remove();
    indiceSelecionado2 = -1;
}

/**
 * Inicializa eventos de busca/seleção de colaboradores
 */
export function initColaboradoresSearch(socket) {
    $(document).off(".colabSearch");
    OS_FOCUS = null;
    indiceSelecionado2 = -1;

    // Dentro de initColaboradoresSearch(socket)
    $(document).on("input.colabSearch", ".buscarColab input", function () {
        if (!podeAcaoProgramacao('editar')) return;
        const input = $(this);
        const termoBruto = input.val();
        const buscaLimpa = termoBruto.trim();
        const prefixoBusca = buscaLimpa.charAt(0);
        const classeFiltro = FILTROS_ATALHO_COLAB[prefixoBusca] || null;
        const termoDigitado = classeFiltro ? buscaLimpa.substring(1) : buscaLimpa;
        const termo = removerAcentos(termoDigitado.toLowerCase());
        const painelDia = input.closest(".painelDia");

        $(".sugestoes").remove();
        indiceSelecionado2 = -1;

        if (termo.length < 1 && !classeFiltro) return;

        const disponiveis = getColaboradoresDisponiveis(painelDia);

        const filtrados = disponiveis.filter(colab => {
            const $colabEl = painelDia.find('.colaborador').filter(function () {
                return $(this).data('id') === colab.id;
            }).first();
            const $nome = $colabEl.find('p.nome');
            const nomeNormalizado = removerAcentos(colab.nome.toLowerCase());

            if (!nomeNormalizado.includes(termo)) return false;
            if (classeFiltro) return $nome.hasClass(classeFiltro);

            return !$nome.hasClass('lider');
        });

        if (filtrados.length > 0) {
            const $lista = $('<div class="sugestoes"></div>');

            filtrados.forEach(({ id, nome }) => {
                const $colab = painelDia.find('.painel_colaboradores .p_colabsDisp .colaborador').filter(function () {
                    return $(this).data('id') === id;
                }).first();

                if ($colab.length === 0) return;

                let cor = '#28a745';
                if ($colab.attr('data-status') === 'ferias'
                    || $colab.hasClass('saude')
                    || $colab.hasClass('paternidade')
                    || $colab.hasClass('maternidade')
                    || $colab.hasClass('falta-indevida')
                    || $colab.hasClass('afastamento')) {
                    cor = '#dc3545';
                } else if ($colab.find('.ocupadoEmOS div').length > 0) {
                    cor = '#ffc107';
                }

                $lista.append(`
                <div class="itemSugestao" data-id="${id}" data-nome="${nome}">
                    <i class="fa-solid fa-circle" style="color:${cor}; margin-right: 2px; font-size: 8px;"></i> ${nome}
                </div>
            `);
            });

            // → calcula posição absoluta do input
            const offset = input.offset();
            const largura = input.outerWidth();

            $lista.css({
                position: 'absolute',
                top: offset.top + input.outerHeight(),
                left: offset.left,
                width: largura,
                zIndex: 9999,
                borderRadius: '0 0 10px 10px',
                maxHeight: '250px',
                overflowY: 'auto',
                boxShadow: '0px 2px 6px rgba(0,0,0,0.2)'
            });

            $('body').append($lista); // renderiza no body

            if (filtrados.length === 1) {
                $lista.find('.itemSugestao').first().addClass('selecionado');
                indiceSelecionado2 = 0;
            }
        }
    });


    // Remover sugestões ao clicar fora
    $(document).on("click.colabSearch", function (e) {
        if (!$(e.target).closest(".sugestoes, .buscarColab input").length) {
            $(".sugestoes").remove();
        }
    });


    // Marca OS em foco
    $(document).on("focusin.colabSearch", ".painel_OS .buscarColab input", function () {
        OS_FOCUS = $(this).closest(".painel_OS");
        indiceSelecionado2 = -1;
    });

    // Clique em sugestão
    $(document).on("click.colabSearch", ".itemSugestao", async function () {
        if (!podeAcaoProgramacao('editar')) return;
        const id = $(this).data("id");
        const nome = $(this).data("nome");

        const $sugestoes = $(this).closest(".sugestoes");
        let osID = $sugestoes.attr("data-os") || $(this).data("os") || null;
        let dia = $sugestoes.attr("data-dia") || $(this).data("dia") || null;

        let $painelDia = dia ? $(`.painelDia[data-dia="${dia}"]`) : $();
        let $osNova = (osID && $painelDia.length)
            ? $painelDia.find(`.p_infoOS[data-os="${osID}"]`).closest(".painel_OS")
            : $();

        // Fallback para OS_FOCUS
        if (!$osNova.length && OS_FOCUS && OS_FOCUS.length) {
            $osNova = OS_FOCUS;
            if (!osID) osID = $osNova.find(".p_infoOS").data("os") || $osNova.find(".lbl_OS").text().trim();
            if (!dia) dia = $osNova.closest(".painelDia").attr("data-dia");
            $painelDia = $osNova.closest(".painelDia");
        }

        // Fallback global
        if ((!$osNova || !$osNova.length) && osID) {
            $osNova = $(`.p_infoOS[data-os="${osID}"]`).closest(".painel_OS");
            if ($osNova.length) {
                $painelDia = $osNova.closest(".painelDia");
                if (!dia) dia = $painelDia.attr("data-dia");
            }
        }

        if (!$osNova.length || !$painelDia.length || !dia || !osID) {
            console.warn("Falha ao resolver painelDia/OS.", {
                osIDTentado: osID,
                diaTentado: dia,
                existePainelDia: !!$painelDia.length,
                existeOSNova: !!$osNova.length,
                OS_FOCUS: !!(OS_FOCUS && OS_FOCUS.length),
                htmlItem: $(this).prop("outerHTML"),
                htmlSugestoes: $sugestoes.prop("outerHTML")
            });
            return false;
        }

        // Evita duplicar se já tem status
        const colaboradorComStatus = $painelDia.find(`.p_colabsDisp .colaborador[data-id="${id}"]`)
            .filter(function () { return $(this).attr("data-status") !== ""; });
        if (colaboradorComStatus.length > 0) return false;

        // Marca como pendente; a OS só muda visualmente depois da confirmação do servidor.
        $painelDia
            .find(`.colaborador[data-id="${id}"]`)
            .addClass("salvando")
            .attr("data-loading", "true");

        // Limpa sugestões
        $osNova.find(".buscarColab input").val("");
        $osNova.find(".sugestoes").remove();

        // WebSocket alocação
        const enviado = await alocarColaboradores(osID, dia, [{ nome, id }]);
        if (!enviado) {
            $painelDia
                .find(`.colaborador[data-id="${id}"][data-loading="true"]`)
                .removeClass("salvando")
                .removeAttr("data-loading");
            return false;
        }

        const $input = $(".buscarColab input:focus").length
            ? $(".buscarColab input:focus")
            : $(this).closest(".painel_OS").find(".buscarColab input").first();
        fecharSugestoes($input);
    });

// Navegação com teclado
$(document).on("keydown.colabSearch", ".buscarColab input", function (e) {
    if (!podeAcaoProgramacao('editar')) return;
    const $input = $(this);
    let $sugestoes = $input.closest(".buscarColab").find(".sugestoes:visible");
    if (!$sugestoes.length) $sugestoes = $(".sugestoes:visible").last();

    const $itens = $sugestoes.find(".itemSugestao");
    if (!$itens.length) return;

    const selecionar = (idx) => {
        $itens.removeClass("selecionado");
        const $sel = $itens.eq(idx).addClass("selecionado");
        const top = $sel.position().top;
        $sugestoes.scrollTop(top + $sugestoes.scrollTop() - ($sugestoes.innerHeight() / 2 - $sel.outerHeight() / 2));
    };

    if (e.key === "ArrowDown") {
        indiceSelecionado2 = (indiceSelecionado2 < 0) ? 0 : (indiceSelecionado2 + 1) % $itens.length;
        selecionar(indiceSelecionado2);
        e.preventDefault();
    } else if (e.key === "ArrowUp") {
        indiceSelecionado2 = (indiceSelecionado2 < 0) ? ($itens.length - 1) : (indiceSelecionado2 - 1 + $itens.length) % $itens.length;
        selecionar(indiceSelecionado2);
        e.preventDefault();
    } else if (e.key === "Enter" || e.key === "Tab") {
        e.preventDefault();
        if (indiceSelecionado2 < 0) indiceSelecionado2 = 0;
        const el = $itens.eq(indiceSelecionado2).get(0);
        if (el) el.click();
        indiceSelecionado2 = -1;
        fecharSugestoes($input);
        setTimeout(() => $input.focus(), 10); // <-- garante o foco após o evento
    } else if (e.key === "Escape") {
        $sugestoes.remove();
        indiceSelecionado2 = -1;
        fecharSugestoes($input);
        setTimeout(() => $input.focus(), 10); // <-- garante o foco após o evento
    }
});

// Hover com mouse atualiza índice
$(document).on("mouseenter.colabSearch", ".itemSugestao", function () {
    const $li = $(this);
    $li.addClass("selecionado").siblings().removeClass("selecionado");
    indiceSelecionado2 = $li.index();
});

}
