import { preencherTabelaAtestar } from "../../utils/dom/preencher-tabela-atestar.js";
import { aplicarPermissoes, carregarPermissoesDinamicas, podeAcaoRH, podeGerenciarAusencias, podeEditarDadosPessoais, podeEditarDadosProfissionais } from "../../state/role.js";
import { preencherTabelaColaboradoresRH } from "../../bootstrap/rh-init.js";
import {
    preencherCbxSetor,
    preencherCbxCargo
} from "./populate-combobox.js";

function configurarCamposPessoais(id, contaGerenciavel) {
    $('#formColaborador').find('input:not([type="hidden"], [type="submit"]), select, textarea').attr({
        'data-rh-acao': id ? 'editarDadosPessoais' : 'cadastrarColaborador',
        'data-rh-proprio': id ?? null,
        'data-rh-desabilitar': '',
        'data-rh-bloqueado': contaGerenciavel ? null : ''
    });
}

export async function initColabForm(idColaborador, contaGerenciavel = true) {
    await carregarPermissoesDinamicas();
    $('#bt_editColab').prop('hidden', !idColaborador).attr('data-rh-proprio', idColaborador ?? null);
    $('#bt_editColab, #camposProfissionais, #bt_editColabProf, #bt_excluirConta')
        .attr('data-rh-bloqueado', contaGerenciavel ? null : '');
    const excluirPropriaConta = Number(idColaborador) === Number(sessionStorage.getItem('id_usuario'));
    $('#bt_excluirConta').prop('hidden', !idColaborador)
        .attr('data-rh-bloqueado', contaGerenciavel && !excluirPropriaConta ? null : '');
    configurarCamposPessoais(idColaborador, contaGerenciavel);
    aplicarPermissoes($('#formColaborador').closest('.cad')[0]);

    $(document).off("submit.colabForm", "#form_atestar");
    $(document).off("submit.colabForm", "#formColaborador");
    $(document).off("submit.colabForm", "#formColaboradorProfissional");


    $(document).on("submit.colabForm", "#formColaborador", async function (e) {
        e.preventDefault();
        
        const botaoClicado = e.originalEvent.submitter?.name || '';
        const formData = $(this).serialize();

        try {

            if (botaoClicado === 'cadColab') {
                if (!podeAcaoRH('cadastrarColaborador')) return;

                const res = await $.ajax({
                    url: '/api/colaboradores/cadastrar',
                    type: 'POST',
                    data: formData,
                    dataType: 'json'
                });

                if (!res.sucesso) {
                    return Toast.fire({
                        icon: "warning",
                        title: "Atenção",
                        theme: "dark",
                        text: res.mensagem
                    });
                }

                // 🔹 Sucesso
                let msg = `Colaborador cadastrado com sucesso!`;
                msg += `\n\nLogin: ${res.id}`;
                msg += `\nSenha: ${res.senhaPadrao}`;
                if (res.empresaSaasVinculada) {
                } else if (res.avisoSaas) {
                    msg += `\n\nAviso: ${res.avisoSaas}`;
                }

                $('#idColaborador').val(res.id);
                $('#idColaboradorPro').val(res.id);

                await Swal.fire({
                    icon: "success",
                    title: "Cadastrado",
                    theme: "dark",
                    text: msg
                });

                // 🔹 Estado UI
                $('#btn_upload').removeClass('hidden-inicial');
                $('#bt_editColab').removeClass('hidden-inicial').prop('hidden', false).attr('data-rh-proprio', res.id);
                $('#bt_excluirConta').prop('hidden', false);
                configurarCamposPessoais(res.id, contaGerenciavel);
                aplicarPermissoes($('#formColaborador').closest('.cad')[0]);
                $('#bt_cadColaborador').addClass('hidden-inicial').prop('disabled', true);

                const $wrap = $('#formColaboradorProfissional');

                await preencherCbxSetor($wrap);
                await preencherCbxCargo($wrap.find('#selectSetor').val(), $wrap);

                // 🔹 Navegação por classe (não use .show())
                $('[data-target=".painel_profissional"]').show();
                
            }

            else if (botaoClicado === 'editColab') {

                const idColaborador = $('#idColaborador').val();
                if (!contaGerenciavel || !podeEditarDadosPessoais(idColaborador)) return;

                const res = await $.ajax({
                    url: `/api/colaboradores/editar/${idColaborador}`,
                    type: 'PUT',
                    data: formData,
                    dataType: 'json'
                });

                if (res.sucesso) {
                    return Toast.fire({
                        icon: "success",
                        theme: 'dark',
                        text: 'Colaborador atualizado com sucesso!'
                    });
                }

                destacarCampoQueFalta(res.mensagem);

                Toast.fire({
                    icon: "warning",
                    theme: 'dark',
                    title: res.mensagem
                });

            }

        } catch (xhr) {

            let mensagem = xhr.responseJSON?.mensagem || "Erro ao processar a solicitação.";

            const ehAviso =
                mensagem.includes('CPF já cadastrado') ||
                mensagem.includes('RG já cadastrado');

            Toast.fire({
                icon: ehAviso ? "warning" : "error",
                title: ehAviso ? "Atenção" : "Erro",
                theme: "dark",
                text: mensagem
            });

        }

    });


    // delega o evento ao document
    $(document).on("submit.colabForm", "#form_atestar", function (e) {
        e.preventDefault();
        if (!podeGerenciarAusencias()) return;

        const $form = $(this);
        const $botao = $form.find('[type="submit"]');
        const dataInicio = String($form.find('[name="periodoinicial"]').val() || "");
        const dataFinal = String($form.find('[name="periodofinal"]').val() || "");
        const $status = $("#atestar-form-status");

        if ($form.data("salvando")) return;

        if (!dataInicio || !dataFinal) {
            $status.text("Informe a data inicial e a data final.");
            return;
        }

        if (dataFinal < dataInicio) {
            $status.text("A data final não pode ser anterior à inicial.");
            return;
        }

        $form.data("salvando", true);
        $botao.prop("disabled", true);
        $status.text("Verificando período...");

        $.ajax({
            url: '/api/colaboradores/atestar',
            type: 'POST',
            data: $form.serialize(),
            dataType: 'json',
            success: function (res) {
                if (!res.sucesso) {
                    $status.text(res.mensagem || "Não foi possível salvar o registro.");
                    return;
                }

                const idColaborador = $form.find('[name="idColab"]').val();
                preencherTabelaAtestar(idColaborador);
                $form[0].reset();
                $form.find('[name="idColab"]').val(idColaborador);
                $status.text("Registro salvo com segurança.");

                const Toast = Swal.mixin({
                    toast: true,
                    position: "top-end",
                    showConfirmButton: false,
                    timer: 3000,
                    timerProgressBar: true
                });
                Toast.fire({
                    icon: "success",
                    theme: 'dark',
                    title: "Registro salvo com sucesso"
                });
            },
            error: function (xhr) {
                $status.text(xhr.responseJSON?.mensagem || "Não foi possível salvar o registro.");
            },
            complete: function () {
                $form.data("salvando", false);
                $botao.prop("disabled", false);
            }
        });
    });


    $(document).on('submit.colabForm', '#formColaboradorProfissional', function (e) {
        e.preventDefault();
        if (!contaGerenciavel || !podeEditarDadosProfissionais()) return;
        const $form = $(this);
        const $botao = $form.find('[type="submit"], button:not([type]), #bt_editColabProf').filter(':visible').last();

        if ($form.data('salvando')) {
            return;
        }

        $form.data('salvando', true);
        $botao.prop('disabled', true).addClass('salvando');

        // Serializa dados do form
        const dados = $form.serializeArray();
        $form.find('#selectSetor:disabled, #selectCargo:disabled').each(function () {
            dados.push({ name: this.name, value: this.value });
        });
        const formData = $.param(dados);

        const idColaborador = $('#idColaboradorPro').val(); // pega do input hidden
        $.ajax({
            url: `/api/colaboradores/editar-profissional/${idColaborador}`,
            type: 'PUT',
            data: formData,
            dataType: 'json',
            success: function (res) {
                if (res.sucesso) {
                    $('[data-target]').show();
                    const msg = res.mensagem || `Dados profissionais atualizados!`;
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
                        icon: res.aprovacaoGestorObras?.criouAprovacao ? "info" : "success",
                        theme: 'dark',
                        title: msg
                    });
                    if (res.aprovacaoGestorObras?.criouAprovacao) {
                        $('#gestorObrasStatus')
                            .text('Aguardando aprovação da Engenharia.')
                            .addClass('pendente');
                    }
                    preencherTabelaColaboradoresRH();
                } else {
                    alert(res.mensagem);
                }
            },
            error: function (xhr) {
                alert(xhr.responseJSON?.mensagem || 'Erro ao salvar os dados profissionais.');
            },
            complete: function () {
                $form.data('salvando', false);
                $botao.prop('disabled', false).removeClass('salvando');
            }
        });
    });
}




function destacarCampoQueFalta(mensagem) {
    // Remove erros anteriores
    $('input').removeClass('input-erro');

    // 🔎 Verifica nome
    if (mensagem.toLowerCase().includes("nome")) {
        const inp = $('[name="nome"]');
        inp.addClass('input-erro').focus();
    }

    // 🔎 Verifica CPF
    if (mensagem.toLowerCase().includes("cpf")) {
        const inp = $('[name="cpf"]');
        inp.addClass('input-erro').focus();
    }
    // 🔎 Verifica E-mail
    if (mensagem.toLowerCase().includes("e-mail")) {
        const inp = $('[name="email"]');
        inp.addClass('input-erro').focus();
    }
}
