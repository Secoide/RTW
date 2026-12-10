const connection = require("../config/db");

let tabelaGarantida = false;

async function garantirTabelas() {
  if (tabelaGarantida) return;

  await connection.query(`
    CREATE TABLE IF NOT EXISTS sistema_notificacoes (
      id_notificacao INT AUTO_INCREMENT PRIMARY KEY,
      tipo VARCHAR(50) NOT NULL,
      referencia VARCHAR(100) NULL,
      mensagem VARCHAR(255) NOT NULL,
      criado_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      ativo TINYINT(1) DEFAULT 1,
      INDEX idx_notificacoes_ativo_criado (ativo, criado_em)
    )
  `);

  await connection.query(`
    CREATE TABLE IF NOT EXISTS sistema_notificacoes_lidas (
      id_notificacao INT NOT NULL,
      id_usuario INT NOT NULL,
      lido_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id_notificacao, id_usuario)
    )
  `);

  try {
    const [colunas] = await connection.query(`
      SHOW COLUMNS FROM sistema_notificacoes LIKE 'id_destinatario'
    `);

    if (!colunas.length) {
      await connection.query(`
        ALTER TABLE sistema_notificacoes
          ADD COLUMN id_destinatario INT NULL AFTER id_notificacao,
          ADD INDEX idx_notificacoes_destinatario (id_destinatario, ativo, criado_em)
      `);
    }
  } catch (err) {
    console.warn("Nao foi possivel garantir id_destinatario em notificacoes:", err.message);
  }

  tabelaGarantida = true;
}

async function criarGlobal({ tipo, referencia, mensagem }) {
  await garantirTabelas();

  const [result] = await connection.query(`
    INSERT INTO sistema_notificacoes (tipo, referencia, mensagem)
    VALUES (?, ?, ?)
  `, [
    tipo,
    referencia || null,
    mensagem
  ]);

  return {
    id_notificacao: result.insertId,
    tipo,
    referencia,
    mensagem
  };
}

async function criarParaUsuario({ idUsuario, tipo, referencia, mensagem }) {
  await garantirTabelas();

  const [result] = await connection.query(`
    INSERT INTO sistema_notificacoes (id_destinatario, tipo, referencia, mensagem)
    VALUES (?, ?, ?, ?)
  `, [
    idUsuario,
    tipo,
    referencia || null,
    mensagem
  ]);

  return {
    id_notificacao: result.insertId,
    id_destinatario: idUsuario,
    tipo,
    referencia,
    mensagem
  };
}

async function criarParaSetor({ setor, tipo, referencia, mensagem }, db = connection) {
  await db.query(`
    INSERT INTO sistema_notificacoes (id_destinatario, tipo, referencia, mensagem)
    SELECT DISTINCT f.id, ?, ?, ?
    FROM funcionarios f
    JOIN tb_cargos c ON c.id = f.cargo
    JOIN tb_setores s ON s.id_catnvl = c.idsetor
    WHERE LOWER(TRIM(s.categoria)) = LOWER(TRIM(?))
      AND NOT EXISTS (
        SELECT 1 FROM funcionarios_contem_exames fe
        JOIN exames e ON e.idexame = fe.idexame
        WHERE fe.idfuncionario = f.id AND LOWER(e.nome) = 'demissional'
      )
  `, [tipo, referencia || null, mensagem, setor]);
}

async function listarNaoLidas(idUsuario, prefixoCalibracao = 'cal:nenhum:%') {
  await garantirTabelas();

  const [rows] = await connection.query(`
    SELECT
      n.id_notificacao,
      n.tipo,
      n.referencia,
      n.mensagem,
      n.criado_em
    FROM sistema_notificacoes n
    LEFT JOIN sistema_notificacoes_lidas l
      ON l.id_notificacao = n.id_notificacao
     AND l.id_usuario = ?
    WHERE n.ativo = 1
      AND (n.id_destinatario IS NULL OR n.id_destinatario = ?)
      AND l.id_notificacao IS NULL
      AND (n.tipo <> 'calibracao_vencimento' OR n.referencia LIKE ?)
    ORDER BY n.criado_em DESC
    LIMIT 50
  `, [idUsuario, idUsuario, prefixoCalibracao]);

  return rows;
}

async function marcarLida(idUsuario, idNotificacao) {
  await garantirTabelas();

  await connection.query(`
    INSERT IGNORE INTO sistema_notificacoes_lidas
      (id_notificacao, id_usuario)
    SELECT id_notificacao, ?
    FROM sistema_notificacoes
    WHERE id_notificacao = ? AND ativo = 1
    LOCK IN SHARE MODE
  `, [idUsuario, idNotificacao]);
}

async function marcarTodasLidas(idUsuario) {
  await garantirTabelas();

  await connection.query(`
    INSERT IGNORE INTO sistema_notificacoes_lidas
      (id_notificacao, id_usuario)
    SELECT id_notificacao, ?
    FROM sistema_notificacoes
    WHERE ativo = 1
      AND (id_destinatario IS NULL OR id_destinatario = ?)
      AND tipo NOT IN ('aprovacao_responsavel_os', 'aprovacao_falta_indevida')
    LOCK IN SHARE MODE
  `, [idUsuario, idUsuario]);
}

async function desativarPorReferencia(referencia) {
  await garantirTabelas();

  if (!referencia) return;

  await connection.query(`
    UPDATE sistema_notificacoes
    SET ativo = 0
    WHERE referencia = ?
  `, [referencia]);
}

async function excluirPorReferencia(referencia, db) {
  const [notificacoes] = await db.query('SELECT id_notificacao FROM sistema_notificacoes WHERE referencia = ?', [referencia]);
  const ids = notificacoes.map(notificacao => notificacao.id_notificacao);
  if (!ids.length) return;

  await db.query('SELECT id_notificacao FROM sistema_notificacoes WHERE id_notificacao IN (?) FOR UPDATE', [ids]);
  await db.query('DELETE FROM sistema_notificacoes_lidas WHERE id_notificacao IN (?)', [ids]);
  await db.query('DELETE FROM sistema_notificacoes WHERE id_notificacao IN (?)', [ids]);
}

module.exports = {
  garantirTabelas,
  criarGlobal,
  criarParaUsuario,
  criarParaSetor,
  listarNaoLidas,
  marcarLida,
  marcarTodasLidas,
  desativarPorReferencia,
  excluirPorReferencia
};
