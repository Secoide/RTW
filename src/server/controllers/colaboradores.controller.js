const ColabService = require('../services/colaboradores.service');
const { ehAdministrador, podeGerenciarConta } = require('../middlewares/nivel.middleware');

function mensagemErroColaborador(err) {
  const mensagem = err?.message || "";
  if (mensagem.includes("Data too long") && mensagem.includes("'endereco'")) {
    return "Endereço muito longo. Reduza o endereço e tente novamente.";
  }
  return mensagem || "Erro ao processar colaborador.";
}

// GET /api/colaboradores
async function getColaboradores(req, res) {
  try {
    const colaboradores = await ColabService.listarColaboradores();
    res.json(colaboradores);
  } catch (err) {
    res.status(500).json({ erro: 'Erro ao listar colaboradores' });
  }
}

// GET /api/colaboradores/:id
async function getColaborador(req, res) {
  try {
    const colaborador = await ColabService.buscarColaborador(req.params.id);
    if (!colaborador) return res.status(404).json({ erro: 'Não encontrado' });
    const contaGerenciavel = await podeGerenciarConta(req.user, colaborador.id);
    res.json({
      ...colaborador,
      contaGerenciavel,
      podeMudarVinculo: contaGerenciavel && (ehAdministrador(req.user) || Number(req.user.id) !== Number(colaborador.id))
    });
  } catch (err) {
    res.status(500).json({ erro: 'Erro ao buscar colaborador' });
  }
}

async function getInfoColaboradorChat(req, res) {
  try {
    const colaborador = await ColabService.buscarColaborador(req.params.id);
    if (!colaborador) return res.status(404).json({ erro: 'Colaborador não encontrado.' });
    const { nome, nomeCargo, nomeSetor } = colaborador;
    return res.json({ nome, cargo: nomeCargo, setor: nomeSetor });
  } catch (err) {
    return res.status(500).json({ erro: 'Não foi possível consultar o colaborador.' });
  }
}

// POST /api/colaboradores
async function createColaborador(req, res) {
  try {
    const novo = await ColabService.criarColaborador(req.body, {
      empresaSaas: req.user?.saas?.empresa || null
    });

    res.status(201).json({
      sucesso: true,
      id: novo.id,
      senhaPadrao: novo.senhaPadrao || null,
      empresaSaasVinculada: !!novo.empresaSaasVinculada,
      avisoSaas: novo.avisoSaas || null
    });

  } catch (err) {
    res.status(400).json({
      sucesso: false,
      mensagem: mensagemErroColaborador(err)
    });
  }
}


// PUT /api/colaboradores/:id (controller.js)
async function updateColaborador(req, res) {
  try {
    const { id } = req.params;

    const resultado = await ColabService.atualizarColaborador(id, req.body);

    // Se o próprio service indicar falha, tratar aqui
    if (!resultado.sucesso) {
      return res.status(400).json({
        sucesso: false,
        mensagem: resultado.mensagem || "Falha ao atualizar colaborador.",
        detalhe: resultado.detalhe || undefined
      });
    }

    // Sucesso
    return res.status(200).json({
      sucesso: true,
      mensagem: resultado.mensagem,
      dados: resultado.dados
    });

  } catch (err) {
    console.error("Erro no controller updateColaborador:", err);

    return res.status(500).json({
      sucesso: false,
      mensagem: "Erro interno ao atualizar o colaborador.",
      detalhe: err.message
    });
  }
}


async function updateProfissionalColab(req, res) {
  try {
    const { id } = req.params; // vem da URL
    const atualizado = await ColabService.atualizarProfissionalColab(id, req.body, req.user);

    res.status(200).json({
      sucesso: true,
      id: atualizado.id,
      mensagem: atualizado.aprovacaoGestorObras?.criouAprovacao
        ? atualizado.aprovacaoGestorObras.mensagem
        : "Dados profissionais atualizados.",
      aprovacaoGestorObras: atualizado.aprovacaoGestorObras || null
    });
  } catch (err) {
    res.status(err.status || 400).json({
      sucesso: false,
      mensagem: err.message
    });
  }
}

//DELETE
async function deleteColaborador(req, res) {
  try {
    const { id } = req.params;

    const userId = Number(req.user.id);

    // 🔐 Não permitir autoexclusão
    if (Number(id) === userId) {
      return res.status(403).json({
        sucesso: false,
        mensagem: "Você não pode excluir sua própria conta."
      });
    }

    const ok = await ColabService.deletarColaborador(id);

    if (!ok) {
      return res.status(404).json({
        sucesso: false,
        mensagem: "Colaborador não encontrado."
      });
    }

    return res.json({
      sucesso: true,
      mensagem: "Colaborador excluído com sucesso."
    });

  } catch (err) {
    console.error("Erro ao deletar colaborador:", err);
    return res.status(500).json({
      sucesso: false,
      mensagem: "Erro interno ao deletar colaborador."
    });
  }
}



// GET /api/colaboradores/:dia
async function getColaboradoresDisp(req, res) {
  try {

    const dataDia = req.query.dataDia;

    const colaboradores = await ColabService.listarColaboradoresDisponiveis(dataDia);

    res.json(colaboradores);
  } catch (err) {
    console.error("❌ Erro no controller getColaboradoresDisp:", err.message);
    console.error(err.stack);
    res.status(500).json({ erro: true, mensagem: "Erro ao buscar colaboradores" });
  }
}

async function getColaboradoresEmOS(req, res) {
  try {
    const dataDia = req.query.dataDia;

    if (req.query.exportacao === "1") {
      if (typeof dataDia !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(dataDia)) {
        return res.status(400).json({ erro: true, mensagem: "Informe a data da programação." });
      }
      return res.json(await ColabService.listarProgramacaoParaExportacao(dataDia));
    }

    if (req.query.ocupacao === "1") {
      const ocupacoes = await ColabService.listarOcupacoesColaboradoresEmOS(dataDia);
      return res.json(ocupacoes);
    }

    const limit = Number(req.query.limit);
    const offset = Number(req.query.offset);
    const busca = String(req.query.busca || "").trim();

    const resultado = await ColabService.listarColaboradoresEmOS(dataDia, {
      limit: Number.isFinite(limit) ? limit : null,
      offset: Number.isFinite(offset) ? offset : 0,
      busca
    });

    res.json(resultado);
  } catch (err) {
    console.error("❌ Erro no controller getColaboradoresEmOS:", err.message);
    console.error(err.stack);
    res.status(500).json({ erro: true, mensagem: "Erro ao buscar colaboradores em OS" });
  }
}

async function excluirColaboradorEmos(req, res, next) {
  try {
    const { osID, id, idNaOS, dataDia } = req.body;

    const result = await ColabService.excluirColaboradorEmOS(osID, id, idNaOS, dataDia);

    res.json(result);
  } catch (err) {
    next(err);
  }
}

// GET /api/colaborador/responsavel/cbx
async function getColaboradorResponsavelOS(req, res) {
  try {
    const colaboradores = await ColabService.listarColaboradoresResponsavelOS();

    res.json(colaboradores);
  } catch (err) {
    console.error("❌ Erro no controller getColaboradorResponsavelOS:", err.message);
    console.error(err.stack);
    res.status(500).json({ erro: true, mensagem: "Erro ao buscar colaborador responsavel OS" });
  }
}

// GET /api/colaborador/cbx
async function getColaboradorCBX(req, res) {
  try {
    const colaboradores = await ColabService.listarColaboradoresCBX();

    res.json(colaboradores);
  } catch (err) {
    console.error("❌ Erro no controller getColaboradorCBX:", err.message);
    console.error(err.stack);
    res.status(500).json({ erro: true, mensagem: "Erro ao buscar colaboradores CBX" });
  }
}

async function getColaboradoresAniversariantes(req, res) {
  try {
    const colaboradores = await ColabService.listarColaboradoresAniversariantes();
    res.json(colaboradores);
  } catch (err) {
    console.error("Erro ao buscar aniversariantes:", err.message);
    res.status(500).json({ erro: "Erro ao buscar aniversariantes" });
  }
}


async function setColaboradorSupervisor(req, res, next) {
  try {
    const { idFno } = req.params;   // aqui pega só o valor
    const { osID, dataDia } = req.body;

    if (!idFno || !osID || !dataDia) {
      return res.status(400).json({ sucesso: false, mensagem: "idFno, osID e dataDia são obrigatórios" });
    }

    const result = await ColabService.setarSupervisor(idFno, osID, dataDia);
    res.json({ sucesso: true, ...result });
  } catch (err) {
    next(err);
  }
}

// Remover supervisor
async function removerSupervisorAtual(req, res, next) {
  try {
    const { osID, dataDia } = req.params;

    if (!osID || !dataDia) {
      return res.status(400).json({ sucesso: false, mensagem: "osID e dataDia são obrigatórios" });
    }

    const result = await ColabService.removerSupervisorAtual(osID, dataDia);

    if (result === 0) {
      return res.status(404).json({ sucesso: false, mensagem: "Nenhum supervisor encontrado para remover." });
    }

    res.json({ sucesso: true, mensagem: "Supervisor removido com sucesso." });
  } catch (err) {
    next(err);
  }
}

async function cadastrarAtestado(req, res) {
  try {
    const resultado = await ColabService.cadastrarAtestado(req.body);
    return res.status(200).json(resultado);
  } catch (err) {
    console.error('Erro ao cadastrar atestado:', err.message);
    return res.status(err.statusCode || 500).json({
      sucesso: false,
      mensagem: err.message || 'Erro ao cadastrar atestado.'
    });
  }
}

async function excluirFaltaPendente(req, res) {
  try {
    const resultado = await ColabService.excluirFaltaPendente(req.params.id);
    return res.json(resultado);
  } catch (err) {
    console.error('Erro ao excluir falta pendente:', err.message);
    return res.status(err.status || 500).json({
      sucesso: false,
      mensagem: err.message || 'Erro ao excluir falta pendente.'
    });
  }
}


async function getHistoricoAtestar(req, res) {
  try {
    const colaborador = await ColabService.buscarHistoricoAtestar(req.params.id);
    if (!colaborador) return res.status(404).json({ erro: 'Não encontrado' });
    res.json(colaborador);
  } catch (err) {
    res.status(500).json({ erro: 'Erro ao buscar historico de atestados do colaborador' });
  }
}

async function getResumoAnualColaborador(req, res) {
  if (Number(req.user?.id) !== 999 && ![4, 5, 6, 7, 99].includes(Number(req.user?.role))) {
    return res.status(403).json({ erro: 'Somente Diretoria, Gerência, RH e ADM podem consultar o resumo anual.' });
  }
  try {
    const anoAtual = new Date().getFullYear();
    const anoInformado = Number(req.query.ano || anoAtual);
    const ano = Number.isInteger(anoInformado) && anoInformado >= 2000 && anoInformado <= anoAtual
      ? anoInformado
      : anoAtual;

    const resumo = await ColabService.buscarResumoAnualColaborador(req.params.id, ano);
    res.json(resumo);
  } catch (err) {
    console.error('Erro ao buscar resumo anual do colaborador:', err);
    res.status(500).json({ erro: 'Erro ao buscar resumo anual do colaborador' });
  }
}

async function downloadAnexoAtestado(req, res) {
  try {
    const arquivo = await ColabService.baixarAnexoAtestado(req.params.id);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${arquivo.nomeArquivo}"`);
    return res.send(arquivo.buffer);
  } catch (err) {
    return res.status(404).json({ erro: err.message || 'PDF do atestado não encontrado.' });
  }
}

async function cadastrarFaltaJustificada(req, res) {
  try {
    const resultado = await ColabService.cadastrarFaltaJustificada({
      data: req.body.data,
      idColab: req.body.idColab,
      file: req.file
    });

    return res.status(201).json(resultado);
  } catch (err) {
    console.error('Erro ao cadastrar falta justificada:', err.message);
    return res.status(400).json({
      sucesso: false,
      mensagem: err.message || 'Erro ao cadastrar falta justificada.'
    });
  }
}

async function solicitarFaltaIndevida(req, res) {
  try {
    const resultado = await ColabService.solicitarFaltaIndevida({
      data: req.body.data,
      idColab: req.body.idColab,
      solicitadoPor: req.user.id
    });

    return res.status(201).json({
      sucesso: true,
      ...resultado
    });
  } catch (err) {
    console.error('Erro ao solicitar análise de falta:', err.message);
    return res.status(400).json({
      sucesso: false,
      mensagem: err.message || 'Erro ao enviar falta para análise.'
    });
  }
}

async function getDadosCPFRG(req, res) {
  try {
    const { dataDia, osID } = req.params;
    const colaborador = await ColabService.buscarDadosCPFRG(dataDia, osID);
    if (!colaborador) return res.status(404).json({ erro: 'Não encontrado' });
    res.json(colaborador);
  } catch (err) {
    res.status(500).json({ erro: 'Erro ao buscar dados do colaborador' });
  }
}

async function getHistoricoColabPorEmpresas(req, res) {
  try {
    const colaborador = await ColabService.buscarHistoricoColabPorEmpresa(req.params.idFuncionario);
    if (!colaborador) return res.status(404).json({ erro: 'Não encontrado' });
    res.json(colaborador);
  } catch (err) {
    res.status(500).json({ erro: 'Erro ao buscar historico de colaborador por empresas' });
  }
}

async function uploadFoto(req, res) {
  try {
    const { id } = req.body;
    const caminhoFoto = await ColabService.salvarFotoPerfil(id, req.file);
    res.json({ novaFotoURL: caminhoFoto });
  } catch (err) {
    console.error('Erro no upload da foto:', err);
    res.status(err.status || 500).json({ error: err.mensagem || 'Erro no upload da foto.' });
  }
}

async function getHallExperiencia(req, res) {

  try {

    const meses = [
      "Janeiro",
      "Fevereiro",
      "Março",
      "Abril",
      "Maio",
      "Junho",
      "Julho",
      "Agosto",
      "Setembro",
      "Outubro",
      "Novembro",
      "Dezembro"
    ];

    const lista =
      await ColabService.getHallExperienciaConnectPear();

    const hoje = new Date();

    const resultado =
      lista.map(colab => {

        const medalhas = [];

        const admissao =
          new Date(colab.data_admissao);

        const anos =
          (hoje - admissao)
          / (1000 * 60 * 60 * 24 * 365.25);

        const anosInteiros =
          Math.floor(anos);

        // =====================================
        // PRÓXIMA CONQUISTA
        // =====================================

        let proximoMarco = 1;

        for (let i = 1; i <= 25; i++) {

          if (
            anos >= (i - 1) &&
            anos < i
          ) {

            proximoMarco = i;
            break;

          }

        }

        const dataMarco =
          new Date(admissao);

        dataMarco.setFullYear(
          admissao.getFullYear()
          + proximoMarco
        );

        const diasRestantes =
          Math.ceil(
            (dataMarco - hoje)
            / (1000 * 60 * 60 * 24)
          );

        // =====================================
        // PROGRESSO
        // =====================================

        const inicioMarco =
          new Date(admissao);

        inicioMarco.setFullYear(
          admissao.getFullYear()
          + (proximoMarco - 1)
        );

        const totalPeriodo =
          dataMarco - inicioMarco;

        const decorrido =
          hoje - inicioMarco;

        const progresso =
          Math.max(
            0,
            Math.min(
              100,
              (decorrido / totalPeriodo) * 100
            )
          );

        // =====================================
        // CONQUISTAS
        // =====================================

        const conquistas =
          colab.conquistas
            ? colab.conquistas
              .split(',')
              .map(item => {

                const [
                  tipo,
                  data
                ] = item.split('|');

                return {
                  tipo,
                  data
                };

              })
            : [];

        const temCipa =
          conquistas.some(
            c => c.tipo === 'CIPA'
          );
        const anosCipa = [...new Set(conquistas
          .filter(c => c.tipo === 'CIPA')
          .map(c => String(c.data || '').slice(0, 4))
          .filter(ano => /^\d{4}$/.test(ano)))].sort();
        const cipaAnoAtual = anosCipa.includes(String(hoje.getFullYear()));

        const temCampanhaSOS = conquistas.some(c => c.tipo === 'CAMPANHA_SOS');
        const temConscienciaAmbiental = conquistas.some(c => c.tipo === 'CONSCIENCIA_AMBIENTAL');
        const temAcaoSolidaria = conquistas.some(c => c.tipo === 'ACAO_SOLIDARIA');

        const temBrigadista =
          conquistas.some(
            c => c.tipo === 'BRIGADISTA'
          );

        const destaqueMes =
          conquistas.find(
            c => c.tipo === 'DESTAQUE_MES'
          );

        const destaqueAno =
          conquistas.find(
            c => c.tipo === 'DESTAQUE_ANO'
          );
        const temInovador =
          conquistas.some(
            c => c.tipo === 'INOVADOR'
          );

        const temEspEquipe =
          conquistas.some(
            c => c.tipo === 'ESPIRITO_EQUIPE'
          );

        const temHeroiSeguranca =
          conquistas.some(
            c => c.tipo === 'HEROI_SEGURANCA'
          );

        const temMentor =
          conquistas.some(
            c => c.tipo === 'MENTOR'
          );

        const temEmbaixador =
          conquistas.some(
            c => c.tipo === 'EMBAIXADOR'
          );

        const temClienteDestaque =
          conquistas.some(
            c => c.tipo === 'CLIENTE_DESTAQUE'
          );

        const temResolveTudo =
          conquistas.some(
            c => c.tipo === 'RESOLVE_TUDO'
          );

        const temLideranca =
          conquistas.some(
            c => c.tipo === 'LIDERANCA'
          );

        const temSuperacao =
          conquistas.some(
            c => c.tipo === 'SUPERACAO'
          );

        const temOrgulhoRTW =
          conquistas.some(
            c => c.tipo === 'ORGULHO_RTW'
          );

        const temSolucaoInteligente =
          conquistas.some(
            c => c.tipo === 'SOLUCAO_INTELIGENTE'
          );

        const temCoruja =
          conquistas.some(
            c => c.tipo === 'CORUJA_RTW'
          );

        const temPrecisao =
          conquistas.some(
            c => c.tipo === 'PRECISAO_RTW'
          );

        const temOrganizacao =
          conquistas.some(
            c => c.tipo === 'ORGANIZACAO_EXEMPLAR'
          );

        const temRespostaRapida =
          conquistas.some(
            c => c.tipo === 'RESPOSTA_RAPIDA'
          );

        const temComunicador =
          conquistas.some(
            c => c.tipo === 'COMUNICADOR_RTW'
          );

        const temAltaPerformance =
          conquistas.some(
            c => c.tipo === 'ALTA_PERFORMANCE'
          );

        const temPontualidade =
          conquistas.some(
            c => c.tipo === 'PONTUALIDADE_OURO'
          );

        const temGuardiaoQualidade =
          conquistas.some(
            c => c.tipo === 'GUARDIAO_QUALIDADE'
          );

        const temComprasEstrategicas =
          conquistas.some(
            c => c.tipo === 'COMPRAS_ESTRATEGICAS'
          );

        const temDocumentadorTecnico =
          conquistas.some(
            c => c.tipo === 'DOCUMENTADOR_TECNICO'
          );

        // =====================================
        // MEDALHAS
        // =====================================
        if (temCoruja) {

          medalhas.push({

            icone: "🦉",

            titulo:
              "Coruja RTW"

          });

        }

        if (temPrecisao) {

          medalhas.push({

            icone: "🎯",

            titulo:
              "Precisão RTW"

          });

        }

        if (temOrganizacao) {

          medalhas.push({

            icone: "📋",

            titulo:
              "Organização Exemplar"

          });

        }

        if (temRespostaRapida) {

          medalhas.push({

            icone: "⚡",

            titulo:
              "Resposta Rápida"

          });

        }

        if (temComunicador) {

          medalhas.push({

            icone: "📡",

            titulo:
              "Comunicador RTW"

          });

        }

        if (temAltaPerformance) {

          medalhas.push({

            icone: "🦾",

            titulo:
              "Alta Performance"

          });

        }

        if (temPontualidade) {

          medalhas.push({

            icone: "⏱️",

            titulo:
              "Pontualidade de Ouro"

          });

        }

        if (temGuardiaoQualidade) {

          medalhas.push({

            icone: "🔐",

            titulo:
              "Guardião da Qualidade"

          });

        }

        if (temComprasEstrategicas) {

          medalhas.push({
            icone: "🪙",
            titulo: "Compras Estratégicas"
          });

        }

        if (temDocumentadorTecnico) {

          medalhas.push({
            icone: "🖊️",
            titulo: "Documentador Técnico"
          });

        }
        if (temCampanhaSOS) {
          medalhas.push({ icone: '🛟', titulo: 'Campanha SOS' });
        }
        if (temConscienciaAmbiental) {
          medalhas.push({ icone: '🌿', titulo: 'Consciência Ambiental' });
        }
        if (temAcaoSolidaria) {
          medalhas.push({ icone: '🤲', titulo: 'Ação Solidária' });
        }
        if (temCipa) {

          medalhas.push({
            icone: "♻️",
            titulo: "Membro da CIPA",
            tooltip: `Membro da CIPA — ${anosCipa.join(', ')}`,
            anos: anosCipa
          });

        }

        if (temBrigadista) {

          medalhas.push({
            icone: "⛑️",
            titulo: "Brigadista"
          });

        }
        if (
          temCipa &&
          temBrigadista
        ) {

          medalhas.push({
            icone: "🛡️",
            titulo: "Guardião da Segurança"
          });

        }
        const mesesPremiados = new Set();
        for (const premio of conquistas.filter(c => c.tipo === 'DESTAQUE_MES')) {
          const competencia = String(premio.data).slice(0, 7);
          if (mesesPremiados.has(competencia)) continue;
          mesesPremiados.add(competencia);

          const data =
            new Date(
              `${premio.data}T12:00:00`
            );

          const nomeMes =
            meses[
            data.getMonth()
            ];

          medalhas.push({

            icone: "🏅",
            data: premio.data,

            titulo:
              `Funcionário do Mês - ${nomeMes}/${data.getFullYear()}`

          });

        }

        if (destaqueAno) {

          const data =
            new Date(
              destaqueAno.data
            );

          medalhas.push({

            icone: "🏆",

            titulo:
              `Destaque do Ano - ${data.getFullYear()}`

          });

        }

        if (temInovador) {

          medalhas.push({

            icone: "💡",

            titulo:
              "Inovador RTW"

          });

        }

        if (temEspEquipe) {

          medalhas.push({

            icone: "🤝",

            titulo:
              "Espírito de Equipe"

          });

        }

        if (temHeroiSeguranca) {

          medalhas.push({

            icone: "🚨",

            titulo:
              "Herói da Segurança"

          });

        }

        if (temMentor) {

          medalhas.push({

            icone: "🎓",

            titulo:
              "Mentor RTW"

          });

        }

        if (temEmbaixador) {

          medalhas.push({

            icone: "🌎",

            titulo:
              "Embaixador RTW"

          });

        }

        if (temClienteDestaque) {

          medalhas.push({

            icone: "💬",

            titulo:
              "Elogiado pelo Cliente"

          });

        }

        if (temResolveTudo) {

          medalhas.push({

            icone: "🧩",

            titulo:
              "Resolve Tudo"

          });

        }

        if (temLideranca) {

          medalhas.push({

            icone: "👔",

            titulo:
              "Liderança Inspiradora"

          });

        }

        if (temSuperacao) {

          medalhas.push({

            icone: "🏔️",

            titulo:
              "Superação"

          });

        }

        if (temOrgulhoRTW) {

          medalhas.push({

            icone: "❤️",

            titulo:
              "Orgulho RTW"

          });

        }

        if (temSolucaoInteligente) {

          medalhas.push({

            icone: "🧠",

            titulo:
              "Solução Inteligente"

          });

        }


        // =====================================
        // ATUAÇÃO EM CAMPO
        // =====================================

        if (colab.estados_atendidos >= 2) {

          medalhas.push({
            icone: "🧭",
            titulo: "Rota Ampliada (+2 estados)"
          });

        }

        if (
          colab.cidades_atendidas >= 50
        ) {

          medalhas.push({

            icone: "🚀",

            titulo:
              "Desbravador (+50 cidades)"

          });

        }
        else if (
          colab.cidades_atendidas >= 20
        ) {

          medalhas.push({

            icone: "✈️",

            titulo:
              "Explorador (+20 cidades)"

          });

        }
        else if (
          colab.cidades_atendidas >= 10
        ) {

          medalhas.push({

            icone: "🧳",

            titulo:
              "Viajante (+10 cidades)"

          });

        }

        if (
          colab.clientes_atendidos >= 100
        ) {

          medalhas.push({

            icone: "🏭",

            titulo:
              "Mestre Multifunção (+100 clientes atendidos)"

          });

        }
        else if (
          colab.clientes_atendidos >= 50
        ) {

          medalhas.push({

            icone: "🏗️",

            titulo:
              "Especialista Multifunção (+50 clientes atendidos)"

          });

        }
        else if (
          colab.clientes_atendidos >= 10
        ) {

          medalhas.push({

            icone: "🚧",

            titulo:
              "Multifunção (+10 clientes atendidos)"

          });

        }

        if (
          colab.total_os >= 1000
        ) {

          medalhas.push({

            icone: "🧰",

            titulo:
              "Mestre das OS (+1000 OS)"

          });

        }
        else if (
          colab.total_os >= 500
        ) {

          medalhas.push({

            icone: "🛠️",

            titulo:
              "Veterano de Campo (+500 OS)"

          });

        }
        else if (
          colab.total_os >= 100
        ) {

          medalhas.push({

            icone: "🔧",

            titulo:
              "Centurião (+100 OS)"

          });

        }
        else if (
          colab.total_os >= 50
        ) {

          medalhas.push({

            icone: "🪚",

            titulo:
              "Operador (+50 OS)"

          });

        } else if (
          colab.total_os >= 10
        ) {

          medalhas.push({

            icone: "✂️",

            titulo:
              "Iniciante de Campo (+10 OS)"

          });

        }
        if (anosInteiros >= 25) {

          medalhas.push({

            icone: "🏰",

            titulo:
              "Patrimônio RTW (25 anos)"

          });

        }
        if (anosInteiros >= 20) {

          medalhas.push({

            icone: "🏛️",

            titulo:
              "Fundação RTW (20 anos)"

          });

        }
        if (anosInteiros >= 15) {

          medalhas.push({

            icone: "👑",

            titulo:
              "Lenda RTW (15 anos)"

          });

        }
        if (anosInteiros >= 10) {

          medalhas.push({

            icone: "⭐",

            titulo:
              "Pilar da RTW (10 anos)"

          });

        }
        if (anosInteiros >= 5) {

          medalhas.push({

            icone: "💎",

            titulo:
              "Mestre RTW (5 anos)"

          });

        }
        // =====================================
        // CLASSE DO CARD
        // =====================================

        let classeCard = '';

        if (destaqueAno) {

          const data =
            new Date(
              destaqueAno.data
            );
          if (
            data.getFullYear() + 1
            ===
            hoje.getFullYear()
          ) {

            classeCard =
              'card-destaque-ano';

          }

        }
        else if (destaqueMes) {

          const data =
            new Date(
              destaqueMes.data
            );

          if (

            data.getMonth() + 1
            ===
            hoje.getMonth()

            &&

            data.getFullYear()
            ===
            hoje.getFullYear()

          ) {

            classeCard =
              'card-destaque-mes';

          }

        }
        if (cipaAnoAtual) {

          classeCard = classeCard + " " +
            'card-cipa';

        }
        if (temBrigadista) {

          classeCard = classeCard + " " +
            'card-brigadista';

        }

        const campanhaSOSAtiva = conquistas.some(conquista => {
          if (conquista.tipo !== 'CAMPANHA_SOS') return false;
          const partes = /^(\d{4})-(\d{2})-(\d{2})$/.exec(conquista.data || '');
          if (!partes) return false;
          const [, ano, mes, dia] = partes.map(Number);
          const inicio = new Date(ano, mes - 1, dia);
          if (inicio.getFullYear() !== ano || inicio.getMonth() !== mes - 1 || inicio.getDate() !== dia) return false;
          if (inicio.getFullYear() !== hoje.getFullYear() || inicio > hoje) return false;
          const limite = new Date(ano, mes - 1 + 6, 1);
          const ultimoDia = new Date(limite.getFullYear(), limite.getMonth() + 1, 0).getDate();
          limite.setDate(Math.min(dia, ultimoDia));
          return hoje < limite;
        });

        // =====================================
        // TÍTULO
        // =====================================

        const marcoDoisMeses = new Date(admissao);
        marcoDoisMeses.setMonth(marcoDoisMeses.getMonth() + 2);

        const marcoSeisMeses = new Date(admissao);
        marcoSeisMeses.setMonth(marcoSeisMeses.getMonth() + 6);

        let titulo =
          "🌰 Origem RTW";

        if (hoje >= marcoDoisMeses)
          titulo =
            "🌱 Aprendiz RTW";

        if (hoje >= marcoSeisMeses)
          titulo =
            "🌳 Crescimento RTW";

        if (anos >= 1)
          titulo =
            "⚡ Parceiro RTW";

        if (anos >= 2)
          titulo =
            "🔰 Veterano RTW";

        if (anos >= 3)
          titulo =
            "♟️ Especialista RTW";

        if (anos >= 4)
          titulo =
            "⚜️ Referência RTW";

        if (anos >= 5)
          titulo =
            "💎 Mestre RTW";

        if (anos >= 10)
          titulo =
            "⭐ Pilar RTW";

        if (anos >= 15)
          titulo =
            "👑 Lenda RTW";

        if (anos >= 20)
          titulo =
            "🏛️ Fundação RTW";

        if (anos >= 25)
          titulo =
            "🏰 Patrimônio RTW";

        const titulosManuais = new Set([
          temCoruja ? "Coruja RTW" : null,
          temPrecisao ? "Precisão RTW" : null,
          temOrganizacao ? "Organização Exemplar" : null,
          temRespostaRapida ? "Resposta Rápida" : null,
          temComunicador ? "Comunicador RTW" : null,
          temAltaPerformance ? "Alta Performance" : null,
          temPontualidade ? "Pontualidade de Ouro" : null,
          temGuardiaoQualidade ? "Guardião da Qualidade" : null,
          temComprasEstrategicas ? "Compras Estratégicas" : null,
          temDocumentadorTecnico ? "Documentador Técnico" : null,
          temCipa ? "Membro da CIPA" : null,
          temCampanhaSOS ? "Campanha SOS" : null,
          temConscienciaAmbiental ? "Consciência Ambiental" : null,
          temAcaoSolidaria ? "Ação Solidária" : null,
          temBrigadista ? "Brigadista" : null,
          temInovador ? "Inovador RTW" : null,
          temEspEquipe ? "Espírito de Equipe" : null,
          temHeroiSeguranca ? "Herói da Segurança" : null,
          temMentor ? "Mentor RTW" : null,
          temEmbaixador ? "Embaixador RTW" : null,
          temClienteDestaque ? "Elogiado pelo Cliente" : null,
          temResolveTudo ? "Resolve Tudo" : null,
          temLideranca ? "Liderança Inspiradora" : null,
          temSuperacao ? "Superação" : null,
          temOrgulhoRTW ? "Orgulho RTW" : null,
          temSolucaoInteligente ? "Solução Inteligente" : null
        ].filter(Boolean));

        for (const premio of conquistas.filter(c => c.tipo === 'DESTAQUE_MES')) {
          const data = new Date(`${premio.data}T12:00:00`);
          titulosManuais.add(
            `Funcionário do Mês - ${meses[data.getMonth()]}/${data.getFullYear()}`
          );
        }

        if (destaqueAno) {
          const data = new Date(destaqueAno.data);
          titulosManuais.add(`Destaque do Ano - ${data.getFullYear()}`);
        }

        const medalhasAutomaticas = medalhas.filter(
          medalha => !titulosManuais.has(medalha.titulo)
        );

        return {

          ...colab,

          anosInteiros,

          titulo,

          classeCard,
          campanha_sos_ativa: campanhaSOSAtiva,

          proximoMarco,

          diasRestantes,

          medalhas,

          medalhas_automaticas: medalhasAutomaticas,

          progresso:
            Number(
              progresso.toFixed(1)
            )

        };

      });

    res.json(resultado);

  } catch (err) {

    console.error(err);

    res.status(500).json({
      erro: err.message
    });

  }

}


async function addConquista(
  req,
  res
) {

  try {

    const dados =
      req.body;

    const resultado =
      await ColabService
        .addConquista(
          dados
        );

    res.json(resultado);

  } catch (err) {

    console.error(err);

    res.status(500).json({

      erro:
        err.message

    });

  }

}

async function getConquistasColaborador(
  req,
  res
) {

  try {

    const dados =
      await ColabService
        .getConquistasColaborador(
          req.params.id
        );

    res.json(dados);

  } catch (err) {

    console.error(err);

    res.status(500).json({

      erro:
        err.message

    });

  }

}

async function removerConquista(
  req,
  res
) {

  try {

    const resultado =
      await ColabService
        .removerConquista(
          req.params.idColaborador,
          req.params.tipo,
          req.query.competencia
        );

    res.json(resultado);

  } catch (err) {

    console.error(err);

    res.status(500).json({

      erro:
        err.message

    });

  }

}

module.exports = {
  getColaboradores,
  getColaborador,
  getInfoColaboradorChat,
  createColaborador,
  updateColaborador,
  updateProfissionalColab,
  deleteColaborador,
  getColaboradoresDisp,
  getColaboradoresEmOS,
  excluirColaboradorEmos,
  getColaboradorResponsavelOS,
  getColaboradorCBX,
  getColaboradoresAniversariantes,
  setColaboradorSupervisor,
  removerSupervisorAtual,
  getHistoricoAtestar,
  downloadAnexoAtestado,
  getResumoAnualColaborador,
  getDadosCPFRG,
  cadastrarAtestado,
  excluirFaltaPendente,
  cadastrarFaltaJustificada,
  solicitarFaltaIndevida,
  getHistoricoColabPorEmpresas,
  uploadFoto,
  getHallExperiencia,
  addConquista,
  getConquistasColaborador,
  removerConquista
};
