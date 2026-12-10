// ======================================================
// 📡 colaboradores.socket.js
// ======================================================

const WebSocket = require("ws");
const connection = require("../config/db");
const ColaboradoresService = require("../services/colaboradores.service");
const NotificacoesModel = require("../models/notificacoes.model");
const PermissoesModel = require("../models/permissoes.model");
const { podeAcaoProgramacao } = require("../services/programacao-permissoes.service");
const { emitirStatusProgDia, criarMensagemStatusDia } = require("./status-dia-socket.js");

// ======================================================
// 🔌 Inicialização do WebSocket
// ======================================================

function initColaboradoresSocket(wss) {
  wss.on("connection", (ws) => {
    console.log("👷 Cliente conectado no socket de colaboradores");

    ws.on("message", async (msg) => {
      let data;
      try {
        data = JSON.parse(msg);
      } catch (err) {
        console.error("❌ Erro ao parsear mensagem:", msg);
        return;
      }

      if (!data || !Object.hasOwn(PERMISSAO_POR_ACAO, data.acao)) return;

      // 🔐 Confere a permissão de quem está logado antes de mexer na programação
      if (!(await podeExecutarAcao(ws, data.acao))) {
        ws.send(JSON.stringify({
          acao: "erro",
          mensagem: "Você não tem permissão para alterar a programação.",
          requestId: data.requestId || null,
          codigo: "SEM_PERMISSAO",
          precisaSincronizar: true
        }));
        return;
      }

      switch (data.acao) {
        // ======================================================
        // 👷 COLABORADORES
        // ======================================================
        case "alocar_colaborador":
          await handleAlocarColaborador(wss, ws, data);
          break;

        case "remover_colaborador":
          await handleRemoverColaborador(wss, ws, data);
          break;

        case "confirmar_alocacao":
          await handleConfirmarAlocacao(wss, ws, data);
          break;

        case "excluir_colaboradorEmOS":
          await handleExcluirColaborador(wss, ws, data);
          break;

        // ======================================================
        // 🔁 PRIORIDADE OS
        // ======================================================
        case "atualizar_prioridade_os":
          await handleAtualizarPrioridadeOS(wss, ws, data);
          break;

        // ======================================================
        // 🔄 TRANSFERÊNCIAS
        // ======================================================
        case "transferir_colaboradores":
          await handleTransferirColaboradores(wss, ws, data);
          break;

        // ======================================================
        // 📅 STATUS DIA PROGRAMAÇÃO
        // ======================================================
        case "mudar_statusProgDia":
          await handleMudarStatusProgDia(wss, ws, data);
          break;

        // ======================================================
        // ⚠️ AÇÃO DESCONHECIDA
        // ======================================================
        default:
          console.warn("⚠️ Ação desconhecida em colaboradores.socket:", data.acao);
      }
    });

    ws.on("close", () => {
      console.log("👋 Cliente desconectado do socket de colaboradores");
    });
  });
}

const PERMISSAO_POR_ACAO = {
  alocar_colaborador: 'editar',
  remover_colaborador: 'editar',
  confirmar_alocacao: 'editar',
  excluir_colaboradorEmOS: 'excluir',
  atualizar_prioridade_os: 'editar',
  transferir_colaboradores: 'editar',
  mudar_statusProgDia: 'finalizarDia'
};

// ======================================================
// 🔐 PERMISSÕES (espelham as regras da tela de programação)
// ======================================================
async function podeExecutarAcao(ws, acao) {
  const sessao = ws.sessao;
  if (!sessao?.id) return false;
  const usuario = { id: sessao.id, role: sessao.nivel };
  const permissao = PERMISSAO_POR_ACAO[acao];
  if (podeAcaoProgramacao(usuario, {}, permissao)) return true;

  try {
    const permissoes = await PermissoesModel.listarMinhasPermissoes(usuario.id);
    return podeAcaoProgramacao(usuario, permissoes, permissao);
  } catch (err) {
    console.error("Erro ao carregar permissões do socket:", err.message);
    return false;
  }
}

// ======================================================
// 🧩 HANDLERS
// ======================================================
// ======================================================
// 🧩 HANDLER: ALOCAR COLABORADOR (com status de integração)
// ======================================================
async function handleAlocarColaborador(wss, ws, { osID, dataDia, nomes }) {
  try {
    const confirmacoes = await ColaboradoresService.alocarColaboradores(osID, dataDia, nomes);

    // broadcast básico
    broadcast(wss, ws, { acao: "alocar_colaborador", osID, dataDia, nomes });

    for (const { idNaOS, idfuncionario, id, nome } of confirmacoes) {
      const idColab = idfuncionario || id;
      if (!idNaOS || !idColab) continue;

      const status_integracao = await ColaboradoresService.buscarStatusIntegracao(
        idColab,
        osID,
        dataDia
      );

      
      const payload = {
        acao: "confirmar_alocacao",
        osID,
        idfuncionario: idColab,
        nome,
        idNaOS,
        status_integracao: status_integracao || "",
        dataDia // 🔥 ESSENCIAL
      };

      // envia para todos (inclusive quem enviou)
      wss.clients.forEach(cliente => {
        if (cliente.readyState === WebSocket.OPEN) {
          cliente.send(JSON.stringify(payload));
        }
      });
    }

  } catch (err) {
    sendError(ws, "Falha ao alocar colaborador", err);
  }
}



async function handleRemoverColaborador(wss, ws, { osID, id, dataDia }) {
  try {
    broadcast(wss, ws, { acao: "remover_colaborador", osID, id, dataDia });
  } catch (err) {
    sendError(ws, "Falha ao remover colaborador", err);
  }
}

async function handleConfirmarAlocacao(wss, ws, { osID, nome, idNaOS }) {
  try {
    broadcast(wss, ws, { acao: "confirmar_alocacao", osID, nome, idNaOS });
  } catch (err) {
    sendError(ws, "Falha ao confirmar alocação", err);
  }
}

async function handleExcluirColaborador(wss, ws, { osID, id, idNaOS, dataDia }) {
  try {
    await ColaboradoresService.excluirColaboradorEmOS(osID, id, idNaOS, dataDia);
    enviarTodos(wss, { acao: "remover_colaborador", osID, id, dataDia });
  } catch (err) {
    sendError(ws, "Falha ao excluir colaborador", err);
  }
}

async function handleTransferirColaboradores(wss, ws, { colaboradores, datas }) {
  try {
    for (const dia of datas) {
      for (const { idColab, idOS, nome } of colaboradores) {
        await ColaboradoresService.alocarColaboradores(idOS, dia, [{ id: idColab, nome }]);
      }
    }

    const payload = {
      acao: "transferencia_concluida",
      colaboradores, // [{ idColab, idOS, nome }]
      datas          // ["2025-09-30", "2025-10-01"]
    };

    // Inclui o remetente no broadcast
    wss.clients.forEach((cliente) => {
      if (cliente.readyState === WebSocket.OPEN) {
        cliente.send(JSON.stringify(payload));
      }
    });
  } catch (err) {
    sendError(ws, "Falha ao transferir colaboradores", err);
  }
}

async function handleMudarStatusProgDia(wss, ws, { statuss, dia, requestId }) {
  const statusNormalizado = Number(statuss);

  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dia)) || ![0, 1].includes(statusNormalizado)) {
    ws.send(JSON.stringify({
      acao: "mudar_statusProgDia_ok",
      sucesso: false,
      requestId,
      mensagem: "Dados invalidos para alterar o status do dia."
    }));
    return;
  }

  const sqlInsert = `
    INSERT INTO tb_programacaostatus (datadia, statuss)
    VALUES (?, ?)
    ON DUPLICATE KEY UPDATE statuss = VALUES(statuss);
  `;

  try {
    await connection.query(sqlInsert, [dia, statusNormalizado]);

    if (statusNormalizado === 1) {
      await NotificacoesModel.criarGlobal({
        tipo: "programacao_lancada",
        referencia: dia,
        mensagem: criarMensagemStatusDia(dia, statusNormalizado)
      });
    }

    ws.send(JSON.stringify({
      acao: "mudar_statusProgDia_ok",
      sucesso: true,
      requestId,
      dia,
      statuss: statusNormalizado
    }));

    emitirStatusProgDia(wss, dia, statusNormalizado, ws);
  } catch (err) {
    sendError(ws, `Erro ao alterar status do dia ${dia}`, err, requestId);
  }
}

async function handleAtualizarPrioridadeOS(wss, ws, { osID, prioridade }) {
  if (!osID) return;

  try {
    broadcast(wss, ws, {
      acao: "atualizar_prioridade_os",
      osID,
      prioridade
    });
  } catch (err) {
    sendError(ws, "Falha ao atualizar prioridade da OS", err);
  }
}

// ======================================================
// ⚙️ UTILS
// ======================================================

function broadcast(wss, ws, data) {
  wss.clients.forEach((cliente) => {
    if (cliente !== ws && cliente.readyState === WebSocket.OPEN) {
      cliente.send(JSON.stringify(data));
    }
  });
}

function enviarTodos(wss, data) {
  wss.clients.forEach((cliente) => {
    if (cliente.readyState === WebSocket.OPEN) {
      cliente.send(JSON.stringify(data));
    }
  });
}

function sendError(ws, mensagem, err, requestId = null) {
  console.error(mensagem, err);
  const detalhe = err?.message || "Erro desconhecido";
  const precisaSincronizar = /Nenhum colaborador|não encontrado|nao encontrado|not found/i.test(detalhe);

  ws.send(JSON.stringify({
    acao: "erro",
    mensagem: `${mensagem}: ${detalhe}`,
    requestId,
    codigo: precisaSincronizar ? "SYNC_REQUIRED" : "ACTION_FAILED",
    precisaSincronizar
  }));
}

module.exports = { initColaboradoresSocket };
