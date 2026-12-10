const connection = require('../config/db');

const setorColaboradorSQL = 'COALESCE(f.idsetor, NULLIF(c.idsetor, 0))';
const cargoVinculadoAoSetorSQL = `(
    (c.idsetor = s.id_catnvl AND s.id_catnvl <> 0)
    OR EXISTS (
      SELECT 1
      FROM setor_cargo sc
      WHERE sc.idsetor = s.id_catnvl AND sc.idcargo = c.id
    )
)`;

let colunaPronta;

function garantirColunaSetorColaborador() {
  if (!colunaPronta) {
    colunaPronta = (async () => {
      const [colunas] = await connection.query("SHOW COLUMNS FROM funcionarios LIKE 'idsetor'");
      if (colunas.length) return;

      try {
        await connection.query('ALTER TABLE funcionarios ADD COLUMN idsetor INT NULL');
      } catch (err) {
        if (err.code !== 'ER_DUP_FIELDNAME') throw err;
      }
    })().catch(err => {
      colunaPronta = null;
      throw err;
    });
  }
  return colunaPronta;
}

module.exports = { cargoVinculadoAoSetorSQL, garantirColunaSetorColaborador, setorColaboradorSQL };
