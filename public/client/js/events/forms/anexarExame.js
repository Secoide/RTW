
import { preencherTabelaColaboradoresRH } from "../../bootstrap/rh-init.js";
import { carregarPermissoesDinamicas, podeAcaoRH } from "../../state/role.js";
import {
    preencherCbxColaborador,
    preencherCbxExame
} from "./populate-combobox.js";

async function open_form_AnexarExame(idColab, idExame) {
    await carregarPermissoesDinamicas();
    if (!podeAcaoRH(Number(idExame) === 3 ? 'desligarColaborador' : 'anexarExame')) return;
    const $wrap = $('#form_anexarExame');

    try {
        // carrega HTML
        const html = await $.get('../html/forms/anexarExame.html');
        $wrap.empty().html(html);
        $('.anexoexame', $wrap).show();

        // espera preencher os combos
        await preencherCbxColaborador();
        await preencherCbxExame();
        $('#selectExame option').filter((_, opcao) => opcao.value && !podeAcaoRH(
            Number(opcao.value) === 3 ? 'desligarColaborador' : 'anexarExame'
        )).remove();
        initControleVencimentoExame();
        initSubmit(idColab != null);
        // agora seleciona o colaborador
        if (idColab != null) {
            $('#selectColaborador').val(String(idColab)).trigger('change');
        }
        if (idExame != null) {
            $('#selectExame').val(String(idExame)).trigger('change');
        }
    } catch (err) {
        alert(`Erro ao carregar janela: ${err.status || ''} ${err.statusText || err.message}`);
    }
}

function initControleVencimentoExame() {
    const aplicarRegra = () => {
        const $option = $("#selectExame option:selected");
        const controlaVencimento = Number($option.data("vencimento") ?? 1) === 1;
        const $vencimento = $("#vencimentoExame");
        const $status = $("#statusVencimentoExame");

        if (!controlaVencimento) {
            $vencimento.data("valorAnterior", $vencimento.val() || "12");
            $vencimento.val("0").prop("readonly", true).addClass("campo-bloqueado");
            $status.addClass("ativo").html('<i class="fa-solid fa-circle-check"></i><span>Sem vencimento</span>');
            return;
        }

        $vencimento
            .val($vencimento.data("valorAnterior") || ($vencimento.val() === "0" ? "12" : $vencimento.val() || "12"))
            .prop("readonly", false)
            .removeClass("campo-bloqueado");
        $status.removeClass("ativo").empty();
    };

    $(document).off("change.controleVencimentoExame", "#selectExame");
    $(document).on("change.controleVencimentoExame", "#selectExame", aplicarRegra);
    aplicarRegra();
}

function initSubmit(manterColaborador = false) {
    $(document).off("submit", "#formAnexarExame");

    // delega o evento ao document
    $(document).on("submit", "#formAnexarExame", function (e) {
        e.preventDefault();

        const form = this;
        const fd = new FormData(form);

        // Exibe a barra de progresso e reseta para 0%
        $('#uploadProgressWrapper').show();
        $('#uploadProgress')
            .css('width', '0%')
            .attr('aria-valuenow', 0)
            .text('0%');

        $.ajax({
            url: '/api/exame/upload',
            type: 'POST',
            data: fd,
            processData: false,
            contentType: false,
            dataType: 'json',

            xhr: function () {
                const xhr = $.ajaxSettings.xhr();
                if (xhr.upload) {
                    xhr.upload.addEventListener('progress', function (e) {
                        if (e.lengthComputable) {
                            const pct = Math.round((e.loaded / e.total) * 100);
                            $('#uploadProgress')
                                .css('width', pct + '%')
                                .attr('aria-valuenow', pct)
                                .text(pct + '%');
                        }
                    });
                }
                return xhr;
            },

            success: function (res) {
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
                Toast.fire({
                    icon: "success",
                    theme: 'dark',
                    title: res.message
                });
                form.reset();
                if (manterColaborador) {
                    $(form).find('#selectColaborador').val(fd.get('idColab')).trigger('change');
                }

                // Finaliza a barra em 100%
                $('#uploadProgress')
                    .css('width', '100%')
                    .attr('aria-valuenow', 100)
                    .text('100%');

                // Opcional: esconder a barra depois de 1s
                setTimeout(() => {
                    $('#uploadProgressWrapper').fadeOut();
                }, 1000);
                preencherTabelaColaboradoresRH();
                document.querySelector('.bt_menu[data-target=".painel_exames"]').click();
            },

            error: function (xhr) {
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
                Toast.fire({
                    icon: "error",
                    theme: 'dark',
                    title: xhr?.responseText || 'Erro ao anexar exame.'
                });
                // Esconde a barra em caso de erro
                $('#uploadProgressWrapper').fadeOut();
            }
        });
    });
};



// exporta (se usar ES modules)
export { open_form_AnexarExame, initSubmit };
