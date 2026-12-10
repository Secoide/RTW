const db = require('../config/db');

async function listarFluxoGeral() {
  const [rows] = await db.query(`
    SELECT l.id, l.id_os, l.titulo, l.status, l.prioridade, l.sem_prazo,
      l.origem_setor, h.status_origem, h.id AS movimento_id,
      DATE_FORMAT(l.prazo, '%Y-%m-%d') AS prazo,
      DATE_FORMAT(CURRENT_DATE, '%Y-%m-%d') AS hoje,
      COALESCE(l.status_atualizado_em, l.atualizado_em, l.criado_em) AS entrada_estagio,
      GREATEST(0, DATEDIFF(CURRENT_DATE, DATE(COALESCE(l.status_atualizado_em, l.atualizado_em, l.criado_em)))) AS dias_no_estagio,
      o.descricao AS os_descricao, e.nome AS cliente, f.nome AS responsavel_nome,
      COALESCE(m.itens, 0) AS itens, COALESCE(m.quantidade, 0) AS quantidade,
      COALESCE(m.separada, 0) AS separada, COALESCE(m.comprada, 0) AS comprada,
      COALESCE(m.itens_prontos, 0) AS itens_prontos
    FROM tb_materiais_listas l
    LEFT JOIN tb_materiais_listas_historico h ON h.id = (
      SELECT MAX(mov.id) FROM tb_materiais_listas_historico mov
      WHERE mov.id_lista = l.id AND mov.status_origem <> mov.status_destino AND mov.status_destino = l.status
    )
    LEFT JOIN tb_obras o ON o.id_OSs = l.id_os
    LEFT JOIN tb_empresa e ON e.id_empresas = o.id_empresa
    LEFT JOIN funcionarios f ON f.id = l.responsavel_id
    LEFT JOIN (
      SELECT id_lista, COUNT(*) AS itens, SUM(quantidade) AS quantidade,
        SUM(COALESCE(quantidade_separada, 0)) AS separada,
        SUM(COALESCE(quantidade_comprada, 0)) AS comprada,
        SUM(CASE WHEN quantidade > 0 AND
          COALESCE(quantidade_separada, 0) >= GREATEST(quantidade - COALESCE(quantidade_comprada, 0), 0)
          THEN 1 ELSE 0 END) AS itens_prontos
      FROM tb_materiais_os GROUP BY id_lista
    ) m ON m.id_lista = l.id
    WHERE l.ativo = 1 AND l.status IN ('orcamento', 'engenharia', 'estoque', 'compras', 'finalizado')
      AND NOT (COALESCE(m.itens, 0) = 0 AND l.criado_por IS NULL AND l.titulo = 'Lista #1'
        AND COALESCE(l.descricao, '') = 'Lista principal de materiais'
        AND l.status = 'orcamento' AND l.origem_setor = 'orcamento' AND COALESCE(l.sem_prazo, 0) = 1)
    ORDER BY entrada_estagio ASC, l.id ASC
  `);
  return require('./material-separacao.model').enriquecerListas(rows);
}

module.exports = { listarFluxoGeral };
