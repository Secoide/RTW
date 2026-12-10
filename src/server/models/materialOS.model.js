const connection = require('../config/db');

let ocColumnReadyPromise = null;
let ocColumnAvailable = null;
let observacaoColumnReadyPromise = null;
let observacaoColumnAvailable = null;
let conferenciaColumnsReadyPromise = null;
let conferenciaColumnsAvailable = null;
let colunasConferenciaLista;
let materialLivreColumnsReadyPromise = null;
let materialLivreColumnsAvailable = null;
let referenciasListaProntas;
const camposReferenciaLista = ["codigo_lista", "fabricante_lista"];

function garantirReferenciasLista() {
  if (!referenciasListaProntas) {
    referenciasListaProntas = (async () => {
      for (const campo of camposReferenciaLista) {
        const [colunas] = await connection.query("SHOW COLUMNS FROM tb_materiais_os LIKE ?", [campo]);
        if (colunas.length) continue;
        try {
          await connection.query(`ALTER TABLE tb_materiais_os ADD COLUMN ${campo} VARCHAR(180) NULL`);
        } catch (erro) {
          if (erro.code !== "ER_DUP_FIELDNAME") throw erro;
        }
      }
      return true;
    })().catch(erro => {
      console.warn("Colunas de referência dos materiais indisponíveis:", erro.message);
      return false;
    });
  }
  return referenciasListaProntas;
}

async function garantirColunaOC() {
  if (ocColumnAvailable === true) return true;
  if (ocColumnAvailable === false) return false;

  if (!ocColumnReadyPromise) {
    ocColumnReadyPromise = (async () => {
      try {
        const [colunas] = await connection.query(`
          SHOW COLUMNS FROM tb_materiais_os LIKE 'oc'
        `);

        if (!colunas.length) {
          await connection.query(`
            ALTER TABLE tb_materiais_os
              ADD COLUMN oc VARCHAR(50) NULL AFTER id_fornecedor
          `);
        }

        ocColumnAvailable = true;
      } catch (err) {
        ocColumnAvailable = false;
        console.warn("Coluna OC indisponivel em tb_materiais_os:", err.message);
      }

      return ocColumnAvailable;
    })();
  }

  return ocColumnReadyPromise;
}

async function garantirColunaObservacao() {
  if (observacaoColumnAvailable === true) return true;
  if (observacaoColumnAvailable === false) return false;

  if (!observacaoColumnReadyPromise) {
    observacaoColumnReadyPromise = (async () => {
      try {
        const [colunas] = await connection.query(`
          SHOW COLUMNS FROM tb_materiais_os LIKE 'observacao'
        `);

        if (!colunas.length) {
          await connection.query(`
            ALTER TABLE tb_materiais_os
              ADD COLUMN observacao VARCHAR(255) NULL AFTER quantidade
          `);
        }

        observacaoColumnAvailable = true;
      } catch (err) {
        observacaoColumnAvailable = false;
        console.warn("Coluna observacao indisponivel em tb_materiais_os:", err.message);
      }

      return observacaoColumnAvailable;
    })();
  }

  return observacaoColumnReadyPromise;
}

async function garantirColunasConferencia() {
  if (conferenciaColumnsAvailable === true) return true;
  if (conferenciaColumnsAvailable === false) return false;

  if (!conferenciaColumnsReadyPromise) {
    conferenciaColumnsReadyPromise = (async () => {
      try {
        const colunasNecessarias = [
          ["conferencia_status", "ADD COLUMN conferencia_status VARCHAR(20) NULL AFTER status"],
          ["conferencia_faltando", "ADD COLUMN conferencia_faltando DECIMAL(10,2) NULL AFTER conferencia_status"],
          ["conferencia_em", "ADD COLUMN conferencia_em DATETIME NULL AFTER conferencia_faltando"]
        ];

        for (const [nome, ddl] of colunasNecessarias) {
          const [colunas] = await connection.query(`
            SHOW COLUMNS FROM tb_materiais_os LIKE ?
          `, [nome]);

          if (!colunas.length) {
            await connection.query(`
              ALTER TABLE tb_materiais_os
                ${ddl}
            `);
          }
        }

        conferenciaColumnsAvailable = true;
      } catch (err) {
        conferenciaColumnsAvailable = false;
        console.warn("Colunas de conferencia indisponiveis em tb_materiais_os:", err.message);
      }

      return conferenciaColumnsAvailable;
    })();
  }

  return conferenciaColumnsReadyPromise;
}

function garantirConferenciaLista() {
  if (!colunasConferenciaLista) colunasConferenciaLista = (async () => {
    for (const nome of ['conferencia_solicitada_em', 'conferencia_concluida_em']) {
      const [colunas] = await connection.query('SHOW COLUMNS FROM tb_materiais_listas LIKE ?', [nome]);
      if (colunas.length) continue;
      try {
        await connection.query(`ALTER TABLE tb_materiais_listas ADD COLUMN ${nome} DATETIME NULL`);
      } catch (erro) {
        if (erro.code !== 'ER_DUP_FIELDNAME') throw erro;
      }
    }
  })().catch(erro => { colunasConferenciaLista = null; throw erro; });
  return colunasConferenciaLista;
}

async function garantirColunasMaterialLivre() {
  if (materialLivreColumnsAvailable === true) return true;
  if (materialLivreColumnsAvailable === false) return false;

  if (!materialLivreColumnsReadyPromise) {
    materialLivreColumnsReadyPromise = (async () => {
      try {
        const [idVariacao] = await connection.query(`
          SHOW COLUMNS FROM tb_materiais_os LIKE 'id_variacao'
        `);

        if (idVariacao.length && String(idVariacao[0].Null || "").toUpperCase() === "NO") {
          await connection.query(`
            ALTER TABLE tb_materiais_os
              MODIFY COLUMN id_variacao INT NULL
          `);
        }

        const colunasNecessarias = [
          ["material_livre_descricao", "ADD COLUMN material_livre_descricao VARCHAR(255) NULL AFTER id_variacao"],
          ["material_livre", "ADD COLUMN material_livre TINYINT(1) NOT NULL DEFAULT 0 AFTER material_livre_descricao"]
        ];

        for (const [nome, ddl] of colunasNecessarias) {
          const [colunas] = await connection.query(`
            SHOW COLUMNS FROM tb_materiais_os LIKE ?
          `, [nome]);

          if (!colunas.length) {
            await connection.query(`
              ALTER TABLE tb_materiais_os
                ${ddl}
            `);
          }
        }

        materialLivreColumnsAvailable = true;
      } catch (err) {
        materialLivreColumnsAvailable = false;
        console.warn("Colunas de material livre indisponiveis em tb_materiais_os:", err.message);
      }

      return materialLivreColumnsAvailable;
    })();
  }

  return materialLivreColumnsReadyPromise;
}

async function getMateriaisByOS(idOS, idLista = null) {
  const temReferenciasLista = await garantirReferenciasLista();
  const temOC = await garantirColunaOC();
  const temObservacao = await garantirColunaObservacao();
  const temConferencia = await garantirColunasConferencia();
  const temMaterialLivre = await garantirColunasMaterialLivre();

  const [rows] = await connection.query(`
    SELECT
      mo.id,
      MAX(mo.id_lista) AS id_lista,
      MAX(mo.id_variacao) AS id_variacao,
      MAX(COALESCE(m.nome, ${temMaterialLivre ? "mo.material_livre_descricao" : "NULL"}, 'Material especifico')) AS nome,
      MAX(COALESCE(m.categoria, 'Especifico')) AS categoria,
      MAX(${temMaterialLivre ? "mo.material_livre_descricao" : "NULL"}) AS material_livre_descricao,
      MAX(${temMaterialLivre ? "CASE WHEN mo.material_livre = 1 OR mo.id_variacao IS NULL THEN 1 ELSE 0 END" : "0"}) AS material_livre,
      MAX(mv.imagem) AS imagem,
      MAX(mv.versao_foto) AS versao_foto,
      MAX(${temReferenciasLista ? "COALESCE(NULLIF(TRIM(mv.codigo), ''), mo.codigo_lista)" : "mv.codigo"}) AS codigo,
      MAX(${temReferenciasLista ? "COALESCE(NULLIF(TRIM(mv.fabricante), ''), mo.fabricante_lista)" : "mv.fabricante"}) AS fabricante,
      ${temReferenciasLista ? "1" : "0"} AS permite_referencia_lista,
      MAX(mv.codigo) AS codigo_catalogo,
      MAX(mv.fabricante) AS fabricante_catalogo,
      MAX(COALESCE(mv.unidade, 'un')) AS unidade,
      MAX(mv.valor_orcamento_atual) AS valor_orcamento_atual,
      MAX(forn_min.menor_valor) AS menor_valor,
      MAX(forn_min.fornecedor_menor_nome) AS fornecedor_menor_nome,
      MAX(forn_sel.nome) AS fornecedor_nome,
      MAX(
        CASE
          WHEN fsel.valor IS NULL THEN NULL
          WHEN COALESCE(fsel.icms, forn_sel.icms, 0) = 0 THEN fsel.valor
          ELSE fsel.valor * (1 + ((17 - COALESCE(fsel.icms, forn_sel.icms, 0)) / 100))
        END
      ) AS valor_escolhido,
      GROUP_CONCAT(
        DISTINCT av.valor
        ORDER BY a.nome ASC
        SEPARATOR ' | '
      ) AS atributos,
      GROUP_CONCAT(
        DISTINCT CONCAT(a.nome, ': ', av.valor)
        ORDER BY a.nome ASC
        SEPARATOR ' | '
      ) AS atributos_descritivos,
      MAX(mo.quantidade) AS quantidade,
      ${temObservacao ? "MAX(mo.observacao)" : "NULL"} AS observacao,
      MAX(mo.quantidade_separada) AS quantidade_separada,
      MAX(mo.quantidade_comprada) AS quantidade_comprada,
      MAX(mo.id_fornecedor) AS id_fornecedor,
      ${temOC ? "MAX(mo.oc)" : "NULL"} AS oc,
      MAX(mo.status) AS status
      ${temConferencia ? `,
      MAX(mo.conferencia_status) AS conferencia_status,
      MAX(mo.conferencia_faltando) AS conferencia_faltando,
      MAX(mo.conferencia_em) AS conferencia_em` : `,
      NULL AS conferencia_status,
      NULL AS conferencia_faltando,
      NULL AS conferencia_em`}
    FROM tb_materiais_os mo
    LEFT JOIN tb_materiais_variacoes mv
      ON mv.id = mo.id_variacao
    LEFT JOIN tb_materiais m
      ON m.id = mv.id_material
    LEFT JOIN tb_materiais_atributos_valores av
      ON av.id_variacao = mv.id
    LEFT JOIN tb_atributos a
      ON a.id = av.id_atributo
    LEFT JOIN tb_materiais_os_fornecedores fsel
      ON fsel.id_material_os = mo.id
      AND fsel.selecionado = TRUE
    LEFT JOIN (
      SELECT
        f.id_material_os,
        MIN(
          CASE
            WHEN f.valor IS NULL THEN NULL
            WHEN COALESCE(f.icms, forn.icms, 0) = 0 THEN f.valor
            ELSE f.valor * (1 + ((17 - COALESCE(f.icms, forn.icms, 0)) / 100))
          END
        ) AS menor_valor,
        SUBSTRING_INDEX(
          GROUP_CONCAT(
            forn.nome
            ORDER BY
              CASE
                WHEN f.valor IS NULL THEN NULL
                WHEN COALESCE(f.icms, forn.icms, 0) = 0 THEN f.valor
                ELSE f.valor * (1 + ((17 - COALESCE(f.icms, forn.icms, 0)) / 100))
              END ASC,
              f.valor ASC
            SEPARATOR '|||'
          ),
          '|||',
          1
        ) AS fornecedor_menor_nome
      FROM tb_materiais_os_fornecedores f
      LEFT JOIN tb_fornecedores forn
        ON forn.id = f.id_fornecedor
      GROUP BY f.id_material_os
    ) forn_min
      ON forn_min.id_material_os = mo.id
    LEFT JOIN tb_fornecedores forn_sel
      ON forn_sel.id = mo.id_fornecedor
    WHERE mo.id_os = ?
      AND (? IS NULL OR mo.id_lista = ?)
    GROUP BY mo.id
    ORDER BY nome ASC
  `, [idOS, idLista || null, idLista || null]);

  return rows;
}

async function getMaterialOSById(id) {
  const temOC = await garantirColunaOC();
  const temObservacao = await garantirColunaObservacao();
  const temMaterialLivre = await garantirColunasMaterialLivre();

  const [rows] = await connection.query(`
    SELECT
      id,
      id_os,
      id_lista,
      id_variacao,
      ${temMaterialLivre ? "material_livre_descricao" : "NULL AS material_livre_descricao"},
      ${temMaterialLivre ? "material_livre" : "0 AS material_livre"},
      quantidade,
      ${temObservacao ? "observacao" : "NULL AS observacao"},
      quantidade_separada,
      quantidade_comprada,
      id_fornecedor,
      ${temOC ? "oc" : "NULL AS oc"},
      status
    FROM tb_materiais_os
    WHERE id = ?
    LIMIT 1
  `, [id]);

  return rows[0] || null;
}

async function getCustoTotalOS(idOS) {
  const [rows] = await connection.query(`
    SELECT
      SUM(
        mo.quantidade *
        COALESCE(
          CASE
            WHEN f.valor IS NULL THEN NULL
            WHEN COALESCE(f.icms, forn.icms, 0) = 0 THEN f.valor
            ELSE f.valor * (1 + ((17 - COALESCE(f.icms, forn.icms, 0)) / 100))
          END,
          0
        )
      ) AS total
    FROM tb_materiais_os mo
    LEFT JOIN tb_materiais_os_fornecedores f
      ON f.id_material_os = mo.id
      AND f.selecionado = TRUE
    LEFT JOIN tb_fornecedores forn
      ON forn.id = f.id_fornecedor
    WHERE mo.id_os = ?
  `, [idOS]);

  return rows[0].total || 0;
}

async function getListasByOS(idOS) {
  await garantirConferenciaLista();
  const [rows] = await connection.query(`
    SELECT
      l.id,
      l.id_os,
      l.titulo,
      l.descricao,
      l.status,
      l.origem_setor,
      l.observacao_rapida,
      l.responsavel_id,
      resp.nome AS responsavel_nome,
      l.prioridade,
      l.prazo,
      l.sem_prazo,
      l.criado_por,
      l.criado_em,
      l.atualizado_em,
      l.conferencia_solicitada_em,
      l.conferencia_concluida_em,
      COALESCE(l.status_atualizado_em, l.atualizado_em, l.criado_em) AS status_atualizado_em,
      DATEDIFF(CURRENT_DATE, DATE(COALESCE(l.status_atualizado_em, l.atualizado_em, l.criado_em))) AS dias_no_estagio,
      COUNT(mo.id) AS itens,
      COALESCE(SUM(CASE
        WHEN COALESCE(mo.quantidade_comprada, 0) >= COALESCE(mo.quantidade, 0)
          AND COALESCE(mo.quantidade, 0) > 0
        THEN 1 ELSE 0
      END), 0) AS itens_comprados,
      COALESCE(SUM(CASE
        WHEN COALESCE(mo.quantidade, 0) > 0
          AND (
            COALESCE(mo.quantidade_comprada, 0) >= COALESCE(mo.quantidade, 0)
            OR COALESCE(mo.quantidade_separada, 0) >= GREATEST(COALESCE(mo.quantidade, 0) - COALESCE(mo.quantidade_comprada, 0), 0)
          )
        THEN 1 ELSE 0
      END), 0) AS itens_separados,
      COALESCE(SUM(mo.quantidade), 0) AS quantidade,
      COALESCE(SUM(mo.quantidade_separada), 0) AS separada,
      COALESCE(SUM(mo.quantidade_comprada), 0) AS comprada
    FROM tb_materiais_listas l
    LEFT JOIN tb_materiais_os mo
      ON mo.id_lista = l.id
    LEFT JOIN funcionarios resp
      ON resp.id = l.responsavel_id
    WHERE l.id_os = ?
      AND l.ativo = 1
    GROUP BY l.id
    HAVING NOT (
      COUNT(mo.id) = 0
      AND l.criado_por IS NULL
      AND l.titulo = 'Lista #1'
      AND COALESCE(l.descricao, '') = 'Lista principal de materiais'
      AND l.status = 'orcamento'
      AND l.origem_setor = 'orcamento'
      AND COALESCE(l.sem_prazo, 0) = 1
    )
    ORDER BY l.id ASC
  `, [idOS]);

  return rows;
}

async function getListasEstoque() {
  const [rows] = await connection.query(`
    SELECT
      l.id,
      l.id_os,
      l.titulo,
      l.descricao,
      l.status,
      l.origem_setor,
      l.observacao_rapida,
      l.responsavel_id,
      resp.nome AS responsavel_nome,
      l.prioridade,
      l.prazo,
      l.sem_prazo,
      l.criado_por,
      l.criado_em,
      l.atualizado_em,
      COALESCE(l.status_atualizado_em, l.atualizado_em, l.criado_em) AS status_atualizado_em,
      DATEDIFF(CURRENT_DATE, DATE(COALESCE(l.status_atualizado_em, l.atualizado_em, l.criado_em))) AS dias_no_estagio,
      o.descricao AS os_descricao,
      e.nome AS cliente,
      COUNT(mo.id) AS itens,
      COALESCE(SUM(CASE
        WHEN COALESCE(mo.quantidade_comprada, 0) >= COALESCE(mo.quantidade, 0)
          AND COALESCE(mo.quantidade, 0) > 0
        THEN 1 ELSE 0
      END), 0) AS itens_comprados,
      COALESCE(SUM(CASE
        WHEN COALESCE(mo.quantidade, 0) > 0
          AND (
            COALESCE(mo.quantidade_comprada, 0) >= COALESCE(mo.quantidade, 0)
            OR COALESCE(mo.quantidade_separada, 0) >= GREATEST(COALESCE(mo.quantidade, 0) - COALESCE(mo.quantidade_comprada, 0), 0)
          )
        THEN 1 ELSE 0
      END), 0) AS itens_separados,
      COALESCE(SUM(mo.quantidade), 0) AS quantidade,
      COALESCE(SUM(mo.quantidade_separada), 0) AS separada,
      COALESCE(SUM(mo.quantidade_comprada), 0) AS comprada
    FROM tb_materiais_listas l
    LEFT JOIN tb_materiais_os mo
      ON mo.id_lista = l.id
    LEFT JOIN funcionarios resp
      ON resp.id = l.responsavel_id
    LEFT JOIN tb_obras o
      ON o.id_OSs = l.id_os
    LEFT JOIN tb_empresa e
      ON e.id_empresas = o.id_empresa
    WHERE l.status = 'estoque'
      AND l.ativo = 1
    GROUP BY l.id
    ORDER BY COALESCE(l.status_atualizado_em, l.atualizado_em, l.criado_em) ASC, l.id ASC
  `);

  return rows;
}

async function getListasConferencia() {
  await garantirConferenciaLista();
  if (!await garantirColunasConferencia()) throw new Error('Estrutura de conferência indisponível.');

  const [rows] = await connection.query(`
    SELECT
      l.id,
      l.id_os,
      l.titulo,
      l.descricao,
      l.status,
      l.origem_setor,
      l.observacao_rapida,
      l.responsavel_id,
      resp.nome AS responsavel_nome,
      l.prioridade,
      l.prazo,
      l.sem_prazo,
      l.criado_por,
      l.criado_em,
      l.atualizado_em,
      COALESCE(l.status_atualizado_em, l.atualizado_em, l.criado_em) AS status_atualizado_em,
      DATEDIFF(CURRENT_DATE, DATE(COALESCE(l.status_atualizado_em, l.atualizado_em, l.criado_em))) AS dias_no_estagio,
      o.descricao AS os_descricao,
      e.nome AS cliente,
      COUNT(mo.id) AS itens,
      SUM(CASE WHEN mo.conferencia_status IS NOT NULL THEN 1 ELSE 0 END) AS itens_conferidos,
      SUM(CASE WHEN mo.conferencia_status = 'faltando' THEN 1 ELSE 0 END) AS itens_faltando,
      SUM(CASE WHEN mo.conferencia_status = 'nao_encontrado' THEN 1 ELSE 0 END) AS itens_nao_encontrados,
      COALESCE(SUM(mo.quantidade), 0) AS quantidade,
      COALESCE(SUM(mo.quantidade_separada), 0) AS separada,
      COALESCE(SUM(mo.quantidade_comprada), 0) AS comprada
    FROM tb_materiais_listas l
    LEFT JOIN tb_materiais_os mo
      ON mo.id_lista = l.id
    LEFT JOIN funcionarios resp
      ON resp.id = l.responsavel_id
    LEFT JOIN tb_obras o
      ON o.id_OSs = l.id_os
    LEFT JOIN tb_empresa e
      ON e.id_empresas = o.id_empresa
    WHERE l.status = 'finalizado'
      AND l.ativo = 1
      AND l.conferencia_solicitada_em IS NOT NULL
      AND l.conferencia_concluida_em IS NULL
    GROUP BY l.id
    HAVING COUNT(mo.id) > 0
    ORDER BY l.conferencia_solicitada_em ASC, l.id ASC
  `);

  return rows;
}

async function getListasPorSetorUsuario(usuarioId) {
  const contexto = await buscarContextoSetorUsuario(usuarioId);
  const estagios = getEstagiosPorContexto(contexto);

  if (!estagios.length) {
    return {
      contexto,
      estagios: [],
      listas: []
    };
  }

  const placeholders = estagios.map(() => "?").join(", ");
  const [rows] = await connection.query(`
    SELECT
      l.id_os,
      o.descricao AS os_descricao,
      e.nome AS cliente_nome,
      MIN(l.status) AS status,
      GROUP_CONCAT(DISTINCT l.status ORDER BY l.status ASC SEPARATOR ',') AS estagios_os,
      GROUP_CONCAT(l.status ORDER BY l.status ASC SEPARATOR ',') AS estagios_listas,
      GROUP_CONCAT(
        CONCAT(
          l.status,
          ':',
          COALESCE(lr.percentual_separacao, 0),
          ':',
          COALESCE(lr.percentual_compra, 0)
        )
        ORDER BY l.status ASC
        SEPARATOR ','
      ) AS progresso_listas,
      COUNT(DISTINCT l.id) AS total_listas,
      GROUP_CONCAT(DISTINCT l.id ORDER BY l.id ASC SEPARATOR ',') AS listas_ids,
      MIN(COALESCE(l.status_atualizado_em, l.atualizado_em, l.criado_em)) AS mais_antiga
    FROM tb_materiais_listas l
    LEFT JOIN tb_obras o
      ON o.id_OSs = l.id_os
    LEFT JOIN tb_empresa e
      ON e.id_empresas = o.id_empresa
    LEFT JOIN (
      SELECT
        mo.id_lista,
        COUNT(mo.id) AS itens,
        ROUND(
          (
            SUM(CASE
              WHEN COALESCE(mo.quantidade, 0) > 0
                AND (
                  COALESCE(mo.quantidade_comprada, 0) >= COALESCE(mo.quantidade, 0)
                  OR COALESCE(mo.quantidade_separada, 0) >= GREATEST(COALESCE(mo.quantidade, 0) - COALESCE(mo.quantidade_comprada, 0), 0)
                )
              THEN 1 ELSE 0
            END) / NULLIF(COUNT(mo.id), 0)
          ) * 100,
          0
        ) AS percentual_separacao,
        ROUND(
          (
            SUM(CASE
              WHEN COALESCE(mo.quantidade_comprada, 0) >= COALESCE(mo.quantidade, 0)
                AND COALESCE(mo.quantidade, 0) > 0
              THEN 1 ELSE 0
            END) / NULLIF(COUNT(mo.id), 0)
          ) * 100,
          0
        ) AS percentual_compra
      FROM tb_materiais_os mo
      GROUP BY mo.id_lista
    ) lr
      ON lr.id_lista = l.id
    WHERE l.ativo = 1
      AND l.status IN (${placeholders})
      AND COALESCE(lr.itens, 0) > 0
    GROUP BY l.id_os, o.descricao, e.nome
    ORDER BY mais_antiga ASC, l.id_os DESC
  `, estagios);

  return {
    contexto,
    estagios,
    listas: rows
  };
}

async function buscarContextoSetorUsuario(usuarioId) {
  const [rows] = await connection.query(`
    SELECT
      f.id,
      f.nome,
      COALESCE(c.cargo, '') AS cargo,
      COALESCE(s.categoria, '') AS setor,
      GREATEST(
        IFNULL(c.nivel_acesso, 0),
        IFNULL(s.nivel_acesso, 0)
      ) AS nivel_acesso
    FROM funcionarios f
    LEFT JOIN tb_cargos c
      ON f.cargo = c.id
    LEFT JOIN tb_setores s
      ON c.idsetor = s.id_catnvl
    WHERE f.id = ?
    LIMIT 1
  `, [usuarioId]);

  return rows[0] || null;
}

function getEstagiosPorContexto(contexto) {
  const texto = normalizarTexto([
    contexto?.cargo,
    contexto?.setor
  ].filter(Boolean).join(" "));
  const nivel = Number(contexto?.nivel_acesso || 0);

  if ([6, 7, 99].includes(nivel)) {
    return ["orcamento", "engenharia", "estoque", "compras"];
  }

  if (texto.includes("compr")) return ["estoque", "compras"];
  if (texto.includes("estoque") || texto.includes("almox")) return ["estoque"];
  if (texto.includes("orcament")) return ["orcamento"];
  if (texto.includes("engenh")) return ["orcamento", "engenharia"];

  return [];
}

function normalizarTexto(valor) {
  return String(valor || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

async function getListaById(id) {
  const [rows] = await connection.query(`
    SELECT *
    FROM tb_materiais_listas
    WHERE id = ?
      AND ativo = 1
    LIMIT 1
  `, [id]);

  return rows[0] || null;
}

async function createMaterialOS(data, db = connection) {
  const temObservacao = await garantirColunaObservacao();
  const temMaterialLivre = await garantirColunasMaterialLivre();
  const materialLivreDescricao = String(data.material_livre_descricao || "").trim();
  const ehMaterialLivre = normalizarBoolean(data.material_livre) || (!data.id_variacao && materialLivreDescricao);

  if (!ehMaterialLivre && !data.id_variacao) {
    throw new Error("Material nao informado");
  }

  if (ehMaterialLivre && !temMaterialLivre) {
    throw new Error("Estrutura para material livre indisponivel");
  }

  const colunas = [
    "id_os",
    "id_lista",
    "id_variacao"
  ];

  const valoresSql = ["?", "?", "?"];
  const parametros = [
    data.id_os,
    data.id_lista || null,
    ehMaterialLivre ? null : data.id_variacao
  ];

  if (temMaterialLivre) {
    colunas.push("material_livre_descricao", "material_livre");
    valoresSql.push("?", "?");
    parametros.push(ehMaterialLivre ? materialLivreDescricao : null, ehMaterialLivre ? 1 : 0);
  }

  colunas.push(
    "quantidade",
    "quantidade_separada",
    "quantidade_comprada",
    "id_fornecedor"
  );

  valoresSql.push("?", "?", "?", "?");
  parametros.push(
    data.quantidade,
    data.quantidade_separada || 0,
    data.quantidade_comprada || 0,
    data.id_fornecedor || null
  );

  if (temObservacao) {
    colunas.push("observacao");
    valoresSql.push("?");
    parametros.push(data.observacao || null);
  }

  const valores = valoresSql.join(", ");
  const origem = data.id_lista
    ? `SELECT ${valores} FROM tb_materiais_listas WHERE id = ? AND ativo = 1 LOCK IN SHARE MODE`
    : `VALUES (${valores})`;
  if (data.id_lista) parametros.push(data.id_lista);

  const [result] = await db.query(`
    INSERT INTO tb_materiais_os
      (${colunas.join(", ")})
    ${origem}
  `, parametros);

  if (!result.affectedRows) throw new Error("Lista de materiais não encontrada.");
  return { insertId: result.insertId };
}

async function createVariacao(data) {
  const [result] = await connection.query(`
    INSERT INTO tb_materiais_variacoes (id_material, codigo, fabricante)
    VALUES (?, ?, ?)
  `, [
    data.id_material,
    data.codigo || null,
    data.fabricante || null
  ]);

  return { insertId: result.insertId };
}

async function addAtributoVariacao(data) {
  let idAtributo;

  const [attr] = await connection.query(`
    SELECT id FROM tb_atributos WHERE nome = ?
  `, [data.atributo]);

  if (!attr.length) {
    const [novo] = await connection.query(`
      INSERT INTO tb_atributos (nome) VALUES (?)
    `, [data.atributo]);
    idAtributo = novo.insertId;
  } else {
    idAtributo = attr[0].id;
  }

  await connection.query(`
    INSERT INTO tb_materiais_atributos_valores
      (id_variacao, id_atributo, valor)
    VALUES (?, ?, ?)
  `, [
    data.id_variacao,
    idAtributo,
    data.valor || null
  ]);

  return true;
}

async function createLista(data, db = connection) {
  const semPrazo = normalizarBoolean(data.sem_prazo);

  const [result] = await db.query(`
    INSERT INTO tb_materiais_listas
      (id_os, titulo, descricao, status, origem_setor, observacao_rapida, responsavel_id, prioridade, prazo, sem_prazo, criado_por, status_atualizado_em)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
  `, [
    data.id_os,
    data.titulo || "Lista de materiais",
    data.descricao || null,
    data.status || data.origem_setor || "orcamento",
    data.origem_setor || "orcamento",
    data.observacao_rapida || null,
    data.responsavel_id || null,
    data.prioridade || "normal",
    semPrazo ? null : (data.prazo || null),
    semPrazo ? 1 : 0,
    data.criado_por || null
  ]);

  await registrarHistoricoLista({
    id_lista: result.insertId,
    acao: "criada",
    status_destino: data.status || data.origem_setor || "orcamento",
    usuario_id: data.criado_por || null,
    motivo: data.motivo || null
  }, db);

  return { insertId: result.insertId };
}

async function updateLista(id, data) {
  const semPrazo = normalizarBoolean(data.sem_prazo);
  const mudaStatus = data.status != null;
  if (mudaStatus) await garantirConferenciaLista();

  const [result] = await connection.query(`
    UPDATE tb_materiais_listas
    SET
      titulo = COALESCE(?, titulo),
      descricao = ?,
      ${mudaStatus ? `conferencia_solicitada_em = IF(status = ?, conferencia_solicitada_em, NULL),
      conferencia_concluida_em = IF(status = ?, conferencia_concluida_em, NULL),` : ''}
      status = COALESCE(?, status),
      origem_setor = COALESCE(?, origem_setor),
      observacao_rapida = ?,
      responsavel_id = ?,
      prioridade = COALESCE(?, prioridade),
      prazo = ?,
      sem_prazo = ?,
      atualizado_em = CURRENT_TIMESTAMP
    WHERE id = ?
      AND ativo = 1
  `, [
    data.titulo ?? null,
    data.descricao ?? null,
    ...(mudaStatus ? [data.status, data.status] : []),
    data.status ?? null,
    data.origem_setor ?? null,
    data.observacao_rapida ?? null,
    data.responsavel_id || null,
    data.prioridade ?? null,
    semPrazo ? null : (data.prazo || null),
    semPrazo ? 1 : 0,
    id
  ]);

  return result.affectedRows > 0;
}

async function avancarLista(id, status, meta = {}) {
  const reiniciarConferencia = status === 'finalizado' || meta.status_origem === 'finalizado';
  if (reiniciarConferencia) await garantirConferenciaLista();
  const Notificacoes = require("./notificacoes.model");
  const setorNotificado = { estoque: "Almoxarifado", compras: "Compras" }[status];
  if (setorNotificado) await Notificacoes.garantirTabelas();
  const db = await connection.getConnection();
  try {
    await db.beginTransaction();
    const [[lista]] = await db.query(`
      SELECT id, id_os, titulo, status
      FROM tb_materiais_listas
      WHERE id = ? AND ativo = 1
      FOR UPDATE
    `, [id]);
    if (!lista || lista.status === status) {
      await db.commit();
      return Boolean(lista);
    }
    if (meta.status_origem && lista.status !== meta.status_origem) {
      throw Object.assign(new Error("O estágio da lista foi alterado. Atualize a tela e tente novamente."), { status: 409 });
    }
    await db.query(`
      UPDATE tb_materiais_listas
      SET status = ?, status_atualizado_em = CURRENT_TIMESTAMP, atualizado_em = CURRENT_TIMESTAMP
      ${reiniciarConferencia ? ', conferencia_solicitada_em = NULL, conferencia_concluida_em = NULL' : ''}
      WHERE id = ? AND ativo = 1
    `, [status, id]);
    await registrarHistoricoLista({
      id_lista: id,
      acao: meta.acao || "status",
      status_origem: lista.status,
      status_destino: status,
      usuario_id: meta.usuario_id || null,
      motivo: meta.motivo || null
    }, db);
    if (setorNotificado) {
      await Notificacoes.criarParaSetor({
        setor: setorNotificado,
        tipo: "lista_materiais_" + status,
        referencia: "lista-material:" + id,
        mensagem: `A lista "${String(lista.titulo || "Lista de materiais").slice(0, 140)}" da OS ${lista.id_os} foi enviada ao estágio ${status === "estoque" ? "Estoque" : "Compras"}.`.slice(0, 255)
      }, db);
    }
    await db.commit();
    return true;
  } catch (erro) {
    await db.rollback();
    throw erro;
  } finally {
    db.release();
  }
}

async function duplicarLista(id, usuarioId = null, idOSDestino = null) {
  const lista = await getListaById(id);
  if (!lista) return null;
  const referenciasLista = await garantirReferenciasLista() ? ", codigo_lista, fabricante_lista" : "";

  const destino = idOSDestino || lista.id_os;
  const temObservacao = await garantirColunaObservacao();
  const temMaterialLivre = await garantirColunasMaterialLivre();

  const nova = await createLista({
    id_os: destino,
    titulo: `${lista.titulo || "Lista"} (copia)`,
    descricao: lista.descricao,
    status: lista.status,
    origem_setor: lista.origem_setor,
    observacao_rapida: lista.observacao_rapida,
    responsavel_id: lista.responsavel_id,
    prioridade: lista.prioridade,
    prazo: lista.prazo,
    sem_prazo: lista.sem_prazo,
    criado_por: usuarioId
  });

  const colunasExtras = temObservacao ? ", observacao" : "";
  const valoresExtras = temObservacao ? ", observacao" : "";
  const colunasMaterialLivre = temMaterialLivre ? ", material_livre_descricao, material_livre" : "";
  const valoresMaterialLivre = temMaterialLivre ? ", material_livre_descricao, material_livre" : "";

  await connection.query(`
    INSERT INTO tb_materiais_os
      (id_os, id_lista, id_variacao${referenciasLista}${colunasMaterialLivre}, quantidade${colunasExtras}, quantidade_separada, quantidade_comprada, id_fornecedor, status)
    SELECT
      ?,
      lista_destino.id,
      id_variacao${referenciasLista},
      ${valoresMaterialLivre ? valoresMaterialLivre.replace(/^, /, "") + "," : ""}
      quantidade${valoresExtras},
      0,
      0,
      NULL,
      'pendente'
    FROM tb_materiais_os
    JOIN tb_materiais_listas lista_destino ON lista_destino.id = ? AND lista_destino.ativo = 1
    WHERE tb_materiais_os.id_lista = ?
    LOCK IN SHARE MODE
  `, [destino, nova.insertId, id]);

  await registrarHistoricoLista({
    id_lista: nova.insertId,
    acao: "duplicada",
    status_destino: lista.status,
    usuario_id: usuarioId,
    motivo: destino === lista.id_os
      ? `Duplicada da lista #${id}`
      : `Copiada da OS ${lista.id_os} para a OS ${destino}`
  });

  return nova;
}

async function transferirLista(id, idOSDestino, usuarioId = null) {
  const lista = await getListaById(id);
  if (!lista) return null;

  const destino = Number(idOSDestino);
  if (!destino || Number(lista.id_os) === destino) return { semAlteracao: true };

  const conn = await connection.getConnection();

  try {
    await conn.beginTransaction();

    const [atualizacao] = await conn.query(`
      UPDATE tb_materiais_listas
      SET id_os = ?,
          atualizado_em = CURRENT_TIMESTAMP
      WHERE id = ?
        AND ativo = 1
    `, [destino, id]);
    if (!atualizacao.affectedRows) {
      await conn.rollback();
      return null;
    }

    await conn.query(`
      UPDATE tb_materiais_os
      SET id_os = ?
      WHERE id_lista = ?
    `, [destino, id]);

    await conn.query(`
      INSERT INTO tb_materiais_listas_historico
        (id_lista, acao, status_origem, status_destino, usuario_id, motivo)
      VALUES (?, ?, ?, ?, ?, ?)
    `, [
      id,
      "transferida",
      lista.status,
      lista.status,
      usuarioId,
      `Transferida da OS ${lista.id_os} para a OS ${destino}`
    ]);

    await conn.commit();
    return { sucesso: true };
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

async function listarHistoricoLista(id) {
  const [rows] = await connection.query(`
    SELECT
      h.id,
      h.id_lista,
      h.acao,
      h.status_origem,
      h.status_destino,
      h.usuario_id,
      u.nome AS usuario_nome,
      h.motivo,
      h.criado_em
    FROM tb_materiais_listas_historico h
    LEFT JOIN funcionarios u
      ON u.id = h.usuario_id
    WHERE h.id_lista = ?
    ORDER BY h.criado_em DESC, h.id DESC
  `, [id]);

  return rows;
}

async function excluirHistoricoLista(idLista, idHistorico) {
  const [resultado] = await connection.query(
    "DELETE FROM tb_materiais_listas_historico WHERE id = ? AND id_lista = ?",
    [idHistorico, idLista]
  );
  return resultado.affectedRows > 0;
}

async function updateMaterialOS(id, data, db = connection) {
  const temOC = await garantirColunaOC();
  const temObservacao = await garantirColunaObservacao();
  const campos = [
    "quantidade = COALESCE(?, quantidade)",
    "quantidade_separada = COALESCE(?, quantidade_separada)",
    "quantidade_comprada = COALESCE(?, quantidade_comprada)",
    "id_fornecedor = COALESCE(?, id_fornecedor)"
  ];
  const parametros = [
    data.quantidade ?? null,
    data.quantidade_separada ?? null,
    data.quantidade_comprada ?? null,
    data.id_fornecedor ?? null
  ];
  const referencias = camposReferenciaLista.filter(campo => Object.hasOwn(data, campo));
  if (referencias.length) {
    if (!await garantirReferenciasLista()) throw new Error("Referências da lista indisponíveis");
    for (const campo of referencias) {
      const colunaCatalogo = campo.replace("_lista", "");
      campos.push(`${campo} = CASE WHEN tb_materiais_os.id_variacao IS NULL OR EXISTS (
        SELECT 1 FROM tb_materiais_variacoes WHERE id = tb_materiais_os.id_variacao
          AND NULLIF(TRIM(${colunaCatalogo}), '') IS NULL
      ) THEN ? ELSE ${campo} END`);
      parametros.push(String(data[campo] ?? "").trim().slice(0, 180) || null);
    }
  }

  if (temObservacao && Object.prototype.hasOwnProperty.call(data, "observacao")) {
    campos.push("observacao = ?");
    parametros.push(data.observacao ?? null);
  }

  if (temOC) {
    campos.push("oc = COALESCE(?, oc)");
    parametros.push(data.oc ?? null);
  }

  campos.push("status = COALESCE(?, status)");
  parametros.push(data.status ?? null, id);

  const [result] = await db.query(`
    UPDATE tb_materiais_os
    SET ${campos.join(",\n      ")}
    WHERE id = ?
  `, parametros);

  return result.affectedRows > 0;
}

const resultadosConferencia = new Set(['ok', 'faltando', 'nao_encontrado']);

function erroConferencia(mensagem, status = 409) {
  return Object.assign(new Error(mensagem), { status });
}

async function comListaConferencia(id, executa) {
  await garantirConferenciaLista();
  if (!await garantirColunasConferencia()) throw erroConferencia('A conferência está indisponível.', 503);
  const db = await connection.getConnection();
  try {
    await db.beginTransaction();
    const [[lista]] = await db.query(`
      SELECT status, conferencia_solicitada_em, conferencia_concluida_em
      FROM tb_materiais_listas WHERE id = ? AND ativo = 1 FOR UPDATE
    `, [id]);
    if (!lista) throw erroConferencia('Lista não encontrada.', 404);
    if (lista.status !== 'finalizado') throw erroConferencia('A lista precisa estar no estágio Finalizado.');
    await executa(db, lista);
    await db.commit();
    return true;
  } catch (erro) {
    await db.rollback();
    throw erro;
  } finally {
    db.release();
  }
}

async function solicitarConferenciaLista(id) {
  return comListaConferencia(id, async (db, lista) => {
    if (lista.conferencia_solicitada_em && !lista.conferencia_concluida_em) return;
    const [itens] = await db.query('SELECT id FROM tb_materiais_os WHERE id_lista = ? FOR UPDATE', [id]);
    if (!itens.length) throw erroConferencia('Adicione materiais à lista antes de solicitar a conferência.', 400);
    await db.query(`
      UPDATE tb_materiais_os SET conferencia_status = NULL, conferencia_faltando = NULL, conferencia_em = NULL
      WHERE id_lista = ?
    `, [id]);
    await db.query(`
      UPDATE tb_materiais_listas SET conferencia_solicitada_em = CURRENT_TIMESTAMP, conferencia_concluida_em = NULL
      WHERE id = ?
    `, [id]);
  });
}

async function concluirConferenciaLista(id) {
  return comListaConferencia(id, async (db, lista) => {
    if (!lista.conferencia_solicitada_em) throw erroConferencia('Solicite a conferência antes de concluir.');
    if (lista.conferencia_concluida_em) return;
    const [itens] = await db.query('SELECT conferencia_status FROM tb_materiais_os WHERE id_lista = ? FOR UPDATE', [id]);
    if (!itens.length || itens.some(item => !resultadosConferencia.has(item.conferencia_status))) {
      throw erroConferencia('Registre o resultado de todos os materiais antes de concluir a conferência.');
    }
    await db.query('UPDATE tb_materiais_listas SET conferencia_concluida_em = CURRENT_TIMESTAMP WHERE id = ?', [id]);
  });
}

async function updateConferenciaMaterialOS(id, data = {}) {
  const { status } = data;
  if (!resultadosConferencia.has(status)) throw erroConferencia('Status de conferência inválido.', 400);
  const faltando = status === 'faltando' ? Number(data.faltando) : null;
  if (status === 'faltando' && (!Number.isFinite(faltando) || faltando <= 0 || faltando > 99999999.99)) {
    throw erroConferencia('Informe uma quantidade faltante válida.', 400);
  }
  const [[item]] = await connection.query('SELECT id_lista FROM tb_materiais_os WHERE id = ?', [id]);
  if (!item?.id_lista) throw erroConferencia('Material não encontrado para conferência.', 404);
  return comListaConferencia(item.id_lista, async (db, lista) => {
    if (!lista.conferencia_solicitada_em || lista.conferencia_concluida_em) {
      throw erroConferencia('A lista não tem uma conferência em andamento.');
    }
    const [result] = await db.query(`
      UPDATE tb_materiais_os SET conferencia_status = ?, conferencia_faltando = ?, conferencia_em = CURRENT_TIMESTAMP
      WHERE id = ? AND id_lista = ?
    `, [status, faltando, id, item.id_lista]);
    if (!result.affectedRows) throw erroConferencia('Material não encontrado para conferência.', 404);
  });
}

async function limparFornecedorMaterialOS(id, itemAtual = {}) {
  const quantidade = Number(itemAtual.quantidade || 0);
  const separada = Number(itemAtual.quantidade_separada || 0);
  const status = separada <= 0
    ? "pendente"
    : separada < quantidade
      ? "parcial"
      : "separado";

  const [result] = await connection.query(`
    UPDATE tb_materiais_os
    SET
      id_fornecedor = NULL,
      quantidade_comprada = 0,
      status = ?
    WHERE id = ?
  `, [status, id]);

  return result.affectedRows > 0;
}

async function deleteMaterialOS(id) {
  const [result] = await connection.query(`
    DELETE FROM tb_materiais_os WHERE id = ?
  `, [id]);

  return result.affectedRows > 0;
}

async function deleteLista(id) {
  const Notificacoes = require('./notificacoes.model');
  const Separacao = require('./material-separacao.model');
  await Promise.all([Notificacoes.garantirTabelas(), Separacao.garantirTabela()]);

  const db = await connection.getConnection();
  try {
    await db.beginTransaction();
    const [[lista]] = await db.query(`
      SELECT id FROM tb_materiais_listas WHERE id = ? AND ativo = 1 FOR UPDATE
    `, [id]);
    if (!lista) {
      await db.commit();
      return null;
    }

    await db.query('SELECT id FROM tb_materiais_os WHERE id_lista = ? FOR UPDATE', [lista.id]);
    const [variacoes] = await db.query(`
      SELECT DISTINCT m.id_variacao
      FROM tb_materiais_os m
      JOIN tb_materiais_os_fornecedores f ON f.id_material_os = m.id
      WHERE m.id_lista = ? AND m.id_variacao IS NOT NULL
    `, [lista.id]);
    await db.query(`
      DELETE f FROM tb_materiais_os_fornecedores f
      JOIN tb_materiais_os m ON m.id = f.id_material_os
      WHERE m.id_lista = ?
    `, [lista.id]);
    await db.query('DELETE FROM tb_materiais_os WHERE id_lista = ?', [lista.id]);
    await db.query('DELETE FROM tb_materiais_separacao WHERE id_lista = ?', [lista.id]);
    await db.query('DELETE FROM tb_materiais_listas_historico WHERE id_lista = ?', [lista.id]);
    await Notificacoes.excluirPorReferencia(`lista-material:${lista.id}`, db);
    await db.query('DELETE FROM tb_materiais_listas WHERE id = ?', [lista.id]);

    await db.commit();
    return { variacoes: variacoes.map(item => item.id_variacao) };
  } catch (erro) {
    await db.rollback();
    throw erro;
  } finally {
    db.release();
  }
}

async function garantirListaPadrao(idOS) {
  const [listas] = await connection.query(`
    SELECT id
    FROM tb_materiais_listas
    WHERE id_os = ?
      AND ativo = 1
    LIMIT 1
  `, [idOS]);

  if (listas.length) return listas[0].id;

  const nova = await createLista({
    id_os: idOS,
    titulo: "Lista #1",
    descricao: "Lista principal de materiais",
    status: "orcamento",
    origem_setor: "orcamento",
    prioridade: "normal",
    sem_prazo: 1
  });

  await connection.query(`
    UPDATE tb_materiais_os
    SET id_lista = ?
    WHERE id_os = ?
      AND id_lista IS NULL
  `, [nova.insertId, idOS]);

  return nova.insertId;
}

async function registrarHistoricoLista({ id_lista, acao, status_origem = null, status_destino = null, usuario_id = null, motivo = null }, db = connection) {
  await db.query(`
    INSERT INTO tb_materiais_listas_historico
      (id_lista, acao, status_origem, status_destino, usuario_id, motivo)
    SELECT id, ?, ?, ?, ?, ?
    FROM tb_materiais_listas
    WHERE id = ? AND ativo = 1
    LOCK IN SHARE MODE
  `, [
    acao,
    status_origem,
    status_destino,
    usuario_id,
    motivo,
    id_lista
  ]);
}

function normalizarBoolean(valor) {
  return valor === true || valor === 1 || valor === '1' || valor === 'true';
}

module.exports = {
  buscarContextoSetorUsuario,
  async prepararImportacaoLista() {
    const estruturas = await Promise.all([
      garantirReferenciasLista(), garantirColunasMaterialLivre(), garantirColunaObservacao(), garantirColunaOC()
    ]);
    if (estruturas.some(disponivel => !disponivel)) throw new Error("Estrutura de materiais indisponível para importar a lista.");
  },
  getMateriaisByOS,
  getMaterialOSById,
  getCustoTotalOS,
  getListasByOS,
  getListasEstoque,
  getListasConferencia,
  getListasPorSetorUsuario,
  getListaById,

  createMaterialOS,
  createVariacao,
  addAtributoVariacao,
  createLista,

  updateMaterialOS,
  updateConferenciaMaterialOS,
  solicitarConferenciaLista,
  concluirConferenciaLista,
  limparFornecedorMaterialOS,
  updateLista,
  avancarLista,
  duplicarLista,
  transferirLista,
  listarHistoricoLista,
  excluirHistoricoLista,

  deleteMaterialOS,
  deleteLista
};
