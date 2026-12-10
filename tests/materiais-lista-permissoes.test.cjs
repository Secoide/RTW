const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const test = require("node:test");
const vm = require("node:vm");

function carregar(lista, contexto, item = { id: 10, id_lista: 1, quantidade: 5 }) {
  const module = { exports: {} };
  vm.runInNewContext(readFileSync("src/server/services/material-lista-permissoes.service.js", "utf8"), {
    module, console,
    require: () => ({
      getListaById: async () => lista,
      getMaterialOSById: async () => item,
      buscarContextoSetorUsuario: async () => contexto
    })
  });
  return module.exports;
}

test("criador gerencia lista e muda estágio mesmo pertencendo a outro setor", () => {
  const { permissoesLista } = carregar();
  const direitos = permissoesLista({ criado_por: 5, status: "compras" }, { id: "5" }, { setor: "Engenharia" });
  assert.equal(direitos.pode_gerenciar, true);
  assert.equal(direitos.pode_mudar_estagio, true);
});

test('no Estoque apenas responsavel edita/exclui; criador e admin sem responsabilidade recebem 403', async () => {
  const { exigirResponsavelItemEstoque } = carregar({ id: 1, status: 'estoque', responsavel_id: 8, criado_por: 5 });
  for (const id of [8, 5, 999]) {
    for (const method of ['PUT', 'DELETE']) {
      let codigo = 200, continuou = false;
      const res = { status(v) { codigo = v; return this; }, json() {} };
      await exigirResponsavelItemEstoque({ params: { id: 10 }, user: { id }, method, body: { quantidade: 6 } }, res, () => { continuou = true; });
      assert.equal(codigo, id === 8 ? 200 : 403);
      assert.equal(continuou, id === 8);
    }
  }
});

test('restricao preserva separacao e OC sem permitir alterar quantidade total junto', async () => {
  const { exigirResponsavelItemEstoque } = carregar({ id: 1, status: 'estoque', responsavel_id: 8 });
  for (const [body, esperado] of [
    [{ quantidade_separada: 2 }, 200],
    [{ quantidade_separada: 2, quantidade: 5 }, 200],
    [{ oc: 'OC123' }, 200],
    [{ quantidade_separada: 2, quantidade: 6 }, 403],
    [{ quantidade: 5, observacao: 'Editar' }, 403],
    [{ id_lista: 2 }, 403]
  ]) {
    let codigo = 200;
    await exigirResponsavelItemEstoque({ params: { id: 10 }, user: { id: 5 }, method: 'PUT', body },
      { status(v) { codigo = v; return this; }, json() {} }, () => {});
    assert.equal(codigo, esperado);
  }
});

test('outros estagios mantem comportamento e Estoque sem responsavel bloqueia edicao', async () => {
  for (const [status, esperado] of [['compras', 200], ['estoque', 403]]) {
    const { exigirResponsavelItemEstoque } = carregar({ id: 1, status, responsavel_id: null });
    let codigo = 200;
    await exigirResponsavelItemEstoque({ params: { id: 10 }, user: { id: 5 }, method: 'DELETE' },
      { status(v) { codigo = v; return this; }, json() {} }, () => {});
    assert.equal(codigo, esperado);
  }
});

test("setor atual permite apenas mudança de estágio, sem exceção por nível administrativo", () => {
  const { permissoesLista } = carregar();
  const lista = { criado_por: 5, status: "compras" };
  const compras = permissoesLista(lista, { id: 6 }, { setor: "Compras" });
  assert.equal(compras.pode_gerenciar, false);
  assert.equal(compras.pode_mudar_estagio, true);
  const admin = permissoesLista(lista, { id: 999, role: 99 }, { setor: "Diretoria", nivel_acesso: 99 });
  assert.equal(admin.pode_gerenciar, false);
  assert.equal(admin.pode_mudar_estagio, false);
  assert.equal(permissoesLista({ criado_por: null, status: "compras" }, { id: 6 }, null).pode_gerenciar, false);
});

test("rotas negam ações de terceiros com 403 e liberam criador e setor conforme a ação", async () => {
  for (const [acao, setor, esperado] of [
    ["pode_gerenciar", "Compras", 403],
    ["pode_mudar_estagio", "Engenharia", 403],
    ["pode_mudar_estagio", "Compras", 200]
  ]) {
    const { exigirPermissaoLista } = carregar({ id: 1, criado_por: 5, status: "compras" }, { setor });
    let codigo = 200;
    let continuou = false;
    const res = { status(valor) { codigo = valor; return this; }, json() {} };
    await exigirPermissaoLista(acao)({ params: { id: 1 }, user: { id: 6 } }, res, () => { continuou = true; });
    assert.equal(codigo, esperado);
    assert.equal(continuou, esperado === 200);
  }
});

test('separacao possui permissao propria para Estoque, criador e administrador sem ampliar os botoes do card', () => {
  const { permissoesLista } = carregar();
  const lista = { criado_por: 5, status: 'estoque' };
  const admin = permissoesLista(lista, { id: 999, role: 99 }, { setor: 'Diretoria' });
  assert.equal(admin.pode_separar, true);
  assert.equal(admin.pode_gerenciar, false);
  assert.equal(admin.pode_mudar_estagio, false);
  assert.equal(permissoesLista(lista, { id: 6 }, { setor: 'Almoxarifado' }).pode_separar, true);
  assert.equal(permissoesLista(lista, { id: 5 }, { setor: 'Engenharia' }).pode_separar, true);
  assert.equal(permissoesLista(lista, { id: 6 }, { setor: 'Engenharia' }).pode_separar, false);
});
