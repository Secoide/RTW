const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function carregar(arquivo, dependencias) {
  const module = { exports: {} };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', arquivo), 'utf8'), {
    module, require: () => dependencias, console
  });
  return module.exports;
}

test('Hall mostra cada mes premiado, sem classificar o premio manual como automatico', async () => {
  const controller = carregar('src/server/controllers/colaboradores.controller.js', {
    getHallExperienciaConnectPear: async () => [{
      id: 1, nome: 'Colaborador', data_admissao: '2024-01-01',
      conquistas: 'DESTAQUE_MES|2026-01-01,DESTAQUE_MES|2026-02-01,DESTAQUE_MES|2026-02-01'
    }]
  });
  let resultado;
  await controller.getHallExperiencia({}, {
    json: dados => { resultado = dados; },
    status: () => { throw Error('Falha ao montar Hall'); }
  });
  const premios = resultado[0].medalhas.filter(m => m.titulo.startsWith('Funcionário do Mês -'));
  assert.equal(premios.length, 2);
  assert.equal(premios[0].titulo, 'Funcionário do Mês - Janeiro/2026');
  assert.equal(premios[1].titulo, 'Funcionário do Mês - Fevereiro/2026');
  assert.equal(premios[1].data, '2026-02-01');
  assert.equal(resultado[0].medalhas_automaticas.some(m => m.titulo.startsWith('Funcionário do Mês -')), false);
});

test('gravacao limita a duplicidade do Destaque do Mes ao mes e ano informado', async () => {
  const calls = [];
  const model = carregar('src/server/models/colaboradores.model.js', {
    query: async (sql, args) => { calls.push({ sql, args }); return [{ affectedRows: 1 }]; }
  });
  await model.addConquista({ id_colaborador: 1, tipo: 'DESTAQUE_MES', data_conquista: '2026-02-01' });
  assert.match(calls[0].sql, /NOT EXISTS/);
  assert.match(calls[0].sql, /DATE_FORMAT\(data_conquista, '%Y-%m'\)/);
  assert.deepEqual(Array.from(calls[0].args), [1, 'DESTAQUE_MES', '2026-02-01', 1, 'DESTAQUE_MES', 'DESTAQUE_MES', '2026-02-01']);
});

test('remocao mensal exige competencia e restringe a alteracao ao mes escolhido', async () => {
  const calls = [];
  const model = carregar('src/server/models/colaboradores.model.js', {
    query: async (sql, args) => { calls.push({ sql, args }); return [{ affectedRows: 1 }]; }
  });
  await assert.rejects(model.removerConquista(1, 'DESTAQUE_MES'), /mês e ano/);
  assert.equal(calls.length, 0);
  await model.removerConquista(1, 'DESTAQUE_MES', '2026-02');
  assert.match(calls[0].sql, /DATE_FORMAT\(data_conquista, '%Y-%m'\) = \?/);
  assert.deepEqual(Array.from(calls[0].args), [1, 'DESTAQUE_MES', 'DESTAQUE_MES', '2026-02']);
  await model.removerConquista(1, 'CAMPANHA_SOS');
  assert.equal(calls.length, 2);
});
