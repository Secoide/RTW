const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

async function consultar(dataAtual, conquistas) {
  const module = { exports: {} };
  class DataFixa extends Date {
    constructor(...args) { super(...(args.length ? args : [dataAtual])); }
  }
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../src/server/controllers/colaboradores.controller.js'), 'utf8'), {
    module, Date: DataFixa, console,
    require: () => ({ getHallExperienciaConnectPear: async () => [{
      id: 1, nome: 'Colaborador', data_admissao: '2024-01-01', conquistas
    }] })
  });
  let resposta;
  await module.exports.getHallExperiencia({}, {
    json: dados => { resposta = dados; },
    status: () => { throw Error('Erro ao consultar Hall'); }
  });
  return resposta[0];
}

test('bandeira SOS fica ativa a partir da conquista, dentro de seis meses', async () => {
  assert.equal((await consultar('2026-06-10T12:00:00', 'CAMPANHA_SOS|2026-06-10')).campanha_sos_ativa, true);
  assert.equal((await consultar('2026-11-24T12:00:00', 'CAMPANHA_SOS|2026-06-10')).campanha_sos_ativa, true);
});

test('bandeira expira ao completar seis meses, preservando a medalha', async () => {
  const colab = await consultar('2026-12-10T12:00:00', 'CAMPANHA_SOS|2026-06-10');
  assert.equal(colab.campanha_sos_ativa, false);
  assert.equal(colab.medalhas.some(m => m.titulo === 'Campanha SOS'), true);
});

test('bandeira nao passa para o ano seguinte nem aparece antes da conquista', async () => {
  assert.equal((await consultar('2027-01-01T12:00:00', 'CAMPANHA_SOS|2026-11-24')).campanha_sos_ativa, false);
  assert.equal((await consultar('2026-11-23T12:00:00', 'CAMPANHA_SOS|2026-11-24')).campanha_sos_ativa, false);
  assert.equal((await consultar('2026-11-24T12:00:00', 'BRIGADISTA|2026-11-01')).campanha_sos_ativa, false);
});

test('prazo respeita meses curtos e ignora data invalida', async () => {
  assert.equal((await consultar('2026-02-28T12:00:00', 'CAMPANHA_SOS|2026-02-31')).campanha_sos_ativa, false);
  assert.equal((await consultar('2026-08-30T12:00:00', 'CAMPANHA_SOS|2026-03-31')).campanha_sos_ativa, true);
  assert.equal((await consultar('2026-09-30T12:00:00', 'CAMPANHA_SOS|2026-03-31')).campanha_sos_ativa, false);
});
