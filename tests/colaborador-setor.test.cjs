const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function carregarModelo(nome, dependencias) {
  const arquivo = path.join(__dirname, '../src/server/models', nome + '.model.js');
  const module = { exports: {} };
  vm.runInNewContext(fs.readFileSync(arquivo, 'utf8'), {
    module,
    require: dependencia => dependencias[dependencia],
  });
  return module.exports;
}

test('salva setores diferentes para colaboradores com o mesmo cargo e valida o vínculo', async () => {
  const alteracoes = [];
  let criacoesDaColuna = 0;
  const banco = {
    async query(sql) {
      if (sql.startsWith('SHOW COLUMNS')) return [[]];
      assert.equal(sql, 'ALTER TABLE funcionarios ADD COLUMN idsetor INT NULL');
      criacoesDaColuna++;
      return [];
    },
    async execute(sql, parametros) {
      if (sql.startsWith('SELECT')) return [[{id: parametros[0]}]];
      assert.match(sql, /SET f\.cargo = c\.id, f\.idsetor = s\.id_catnvl/);
      assert.match(sql, /sc\.idsetor = s\.id_catnvl AND sc\.idcargo = c\.id/);
      const [cargo, setor, , , , colaborador] = parametros;
      assert.match(sql, /WHERE f\.id = \?/);
      if (setor === 99) return [{affectedRows: 0}];
      alteracoes.push({colaborador, cargo, setor});
      return [{affectedRows: 1}];
    },
  };
  const setor = carregarModelo('colaborador-setor', {'../config/db': banco});
  const colaboradores = carregarModelo('colaboradores', {'../config/db': banco, './colaborador-setor.model': setor});

  await Promise.all([
    colaboradores.updateProfissionalColab(1, {cargo: 106, setor: 5}),
    colaboradores.updateProfissionalColab(2, {cargo: 106, setor: 8}),
  ]);
  await assert.rejects(colaboradores.updateProfissionalColab(2, {cargo: 106, setor: 99}), /cargo vinculado/);
  assert.equal(criacoesDaColuna, 1);
  assert.deepEqual(alteracoes, [
    {colaborador: 1, cargo: 106, setor: 5},
    {colaborador: 2, cargo: 106, setor: 8},
  ]);
});

test('RH e perfil valorizam o setor individual e ignoram o setor zero do cargo legado', async () => {
  const consultas = [];
  const banco = {
    async query(sql) {
      consultas.push(sql);
      return [[]];
    },
  };
  const setor = carregarModelo('colaborador-setor', {'../config/db': banco});
  const dependencias = {
    '../config/db': banco,
    './colaborador-setor.model': {...setor, garantirColunaSetorColaborador: async () => {}},
  };
  await carregarModelo('colaboradores', dependencias).getColaboradorById(1);
  await carregarModelo('rh', dependencias).getListaGeralRH();
  for (const sql of consultas) {
    assert.match(sql, /COALESCE\(f\.idsetor, NULLIF\(c\.idsetor, 0\)\) = nv\.id_catnvl/);
  }
  assert.match(consultas[0], /nv\.id_catnvl AS setor/);
  assert.match(consultas[1], /WHERE COALESCE\(f\.idsetor, NULLIF\(c\.idsetor, 0\)\) = 1/);
});
