const pool = require('../config/db');
let tabelaPronta;

function garantirTabela() {
  if (!tabelaPronta) tabelaPronta = pool.query(`
    CREATE TABLE IF NOT EXISTS tb_materiais_separacao (
      id_lista INT NOT NULL PRIMARY KEY,
      ativo TINYINT(1) NOT NULL DEFAULT 0,
      usuario_id INT NOT NULL,
      entrada_estagio DATETIME NULL,
      iniciada_em DATETIME NOT NULL,
      encerrada_em DATETIME NULL
    )
  `).catch(erro => { tabelaPronta = null; throw erro; });
  return tabelaPronta;
}

async function enriquecerListas(listas) {
  if (!listas.length) return listas;
  await garantirTabela();
  const [ativas] = await pool.query(`
    SELECT s.id_lista, s.usuario_id, s.iniciada_em, f.nome AS separacao_responsavel
    FROM tb_materiais_separacao s
    JOIN tb_materiais_listas l ON l.id = s.id_lista
    LEFT JOIN funcionarios f ON f.id = s.usuario_id
    WHERE s.ativo = 1 AND l.ativo = 1 AND l.status = 'estoque'
      AND s.entrada_estagio <=> COALESCE(l.status_atualizado_em, l.atualizado_em, l.criado_em)
  `);
  const porId = new Map(ativas.map(s => [String(s.id_lista), s]));
  return listas.map(lista => {
    const ativa = porId.get(String(lista.id));
    return { ...lista, em_separacao: Boolean(ativa), separacao_usuario_id: ativa?.usuario_id || null,
      separacao_responsavel: ativa?.separacao_responsavel || null, separacao_iniciada_em: ativa?.iniciada_em || null };
  });
}

async function alterarSeparacao(idLista, usuarioId, iniciar) {
  await garantirTabela();
  const db = await pool.getConnection();
  try {
    await db.beginTransaction();
    const [[lista]] = await db.query(`
      SELECT id, status, COALESCE(status_atualizado_em, atualizado_em, criado_em) AS entrada_estagio
      FROM tb_materiais_listas WHERE id = ? AND ativo = 1 FOR UPDATE
    `, [idLista]);
    if (!lista || lista.status !== 'estoque') throw Object.assign(new Error('A lista não está mais no Estoque. Atualize a tela.'), { status: 409 });
    const [[atual]] = await db.query(`SELECT *, (entrada_estagio <=> ?) AS mesma_entrada FROM tb_materiais_separacao WHERE id_lista = ?`, [lista.entrada_estagio, idLista]);
    if (iniciar && Number(atual?.ativo) === 1 && Number(atual.mesma_entrada) === 1) {
      if (String(atual.usuario_id) !== String(usuarioId)) throw Object.assign(new Error('Esta lista já está sendo separada por outro colaborador.'), { status: 409 });
      await db.commit();
      return { em_separacao: true };
    }
    if (iniciar) {
      const [[resumo]] = await db.query('SELECT COUNT(*) AS itens FROM tb_materiais_os WHERE id_lista = ?', [idLista]);
      if (!Number(resumo.itens)) throw Object.assign(new Error('Adicione materiais à lista antes de começar a separação.'), { status: 400 });
      await db.query(`
        INSERT INTO tb_materiais_separacao (id_lista, ativo, usuario_id, entrada_estagio, iniciada_em, encerrada_em)
        VALUES (?, 1, ?, ?, CURRENT_TIMESTAMP, NULL)
        ON DUPLICATE KEY UPDATE ativo = 1, usuario_id = VALUES(usuario_id), entrada_estagio = VALUES(entrada_estagio),
          iniciada_em = CURRENT_TIMESTAMP, encerrada_em = NULL
      `, [idLista, usuarioId, lista.entrada_estagio]);
    } else {
      await db.query('UPDATE tb_materiais_separacao SET ativo = 0, encerrada_em = CURRENT_TIMESTAMP WHERE id_lista = ?', [idLista]);
    }
    await db.commit();
    return { em_separacao: iniciar };
  } catch (erro) {
    await db.rollback();
    throw erro;
  } finally {
    db.release();
  }
}

module.exports = { garantirTabela, enriquecerListas, alterarSeparacao };
