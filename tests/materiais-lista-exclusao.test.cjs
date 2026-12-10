const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const test = require('node:test');
const vm = require('node:vm');

function carregar(caminho, dependencias) {
  const module = { exports: {} };
  vm.runInNewContext(readFileSync(`src/server/${caminho}.js`, 'utf8'), {
    module,
    require(nome) {
      assert.ok(Object.hasOwn(dependencias, nome), nome);
      return dependencias[nome];
    },
    console
  });
  return module.exports;
}

function cenario(falharAoExcluirLista = false) {
  const inicial = {
    listas: [{ id: 8, id_os: 2950 }, { id: 80, id_os: 2950 }, { id: 75, id_os: 2950 }],
    itens: [{ id: 102, id_lista: 8, id_variacao: 15 }, { id: 103, id_lista: 8, id_variacao: null },
      { id: 104, id_lista: 80, id_variacao: 15 }],
    cotacoes: [{ id: 1, id_material_os: 102 }, { id: 2, id_material_os: 103 }, { id: 3, id_material_os: 104 }],
    separacoes: [8, 80],
    historico: [8, 75, 80],
    avisos: [{ id_notificacao: 10, referencia: 'lista-material:8' }, { id_notificacao: 20, referencia: 'lista-material:80' }],
    lidas: [10, 20]
  };
  let dados = structuredClone(inicial);
  let anterior;
  const eventos = [];
  const recalculos = [];
  const db = {
    async beginTransaction() { anterior = structuredClone(dados); eventos.push('iniciar'); },
    async commit() { eventos.push('confirmar'); },
    async rollback() { dados = anterior; eventos.push('reverter'); },
    release() { eventos.push('liberar'); },
    async query(sql, [id]) {
      const consulta = sql.trim().replace(/\s+/g, ' ');
      const itens = dados.itens.filter(item => item.id_lista === id);
      const idsItens = new Set(itens.map(item => item.id));
      if (consulta.startsWith('SELECT id FROM tb_materiais_listas ')) {
        assert.match(consulta, /WHERE id = \? AND ativo = 1 FOR UPDATE$/);
        return [dados.listas.filter(lista => lista.id === Number(id))];
      }
      if (consulta === 'SELECT id FROM tb_materiais_os WHERE id_lista = ? FOR UPDATE') return [itens];
      if (consulta.startsWith('SELECT DISTINCT m.id_variacao ')) {
        assert.match(consulta, /f.id_material_os = m.id WHERE m.id_lista = \? AND m.id_variacao IS NOT NULL$/);
        return [itens.filter(item => item.id_variacao != null && dados.cotacoes.some(c => c.id_material_os === item.id))];
      }
      if (consulta.startsWith('DELETE f FROM tb_materiais_os_fornecedores ')) {
        assert.match(consulta, /m.id = f.id_material_os WHERE m.id_lista = \?$/);
        dados.cotacoes = dados.cotacoes.filter(cotacao => !idsItens.has(cotacao.id_material_os));
      } else if (consulta === 'DELETE FROM tb_materiais_os WHERE id_lista = ?') {
        assert.ok(dados.cotacoes.every(cotacao => !idsItens.has(cotacao.id_material_os)));
        dados.itens = dados.itens.filter(item => item.id_lista !== id);
      } else if (consulta === 'DELETE FROM tb_materiais_separacao WHERE id_lista = ?') {
        dados.separacoes = dados.separacoes.filter(idLista => idLista !== id);
      } else if (consulta === 'DELETE FROM tb_materiais_listas_historico WHERE id_lista = ?') {
        dados.historico = dados.historico.filter(idLista => idLista !== id);
      } else if (consulta === 'SELECT id_notificacao FROM sistema_notificacoes WHERE referencia = ?') {
        return [dados.avisos.filter(aviso => aviso.referencia === id)];
      } else if (consulta === 'SELECT id_notificacao FROM sistema_notificacoes WHERE id_notificacao IN (?) FOR UPDATE') {
        return [dados.avisos.filter(aviso => id.includes(aviso.id_notificacao))];
      } else if (consulta === 'DELETE FROM sistema_notificacoes_lidas WHERE id_notificacao IN (?)') {
        dados.lidas = dados.lidas.filter(idAviso => !id.includes(idAviso));
      } else if (consulta === 'DELETE FROM sistema_notificacoes WHERE id_notificacao IN (?)') {
        dados.avisos = dados.avisos.filter(aviso => !id.includes(aviso.id_notificacao));
      } else if (consulta === 'DELETE FROM tb_materiais_listas WHERE id = ?') {
        if (falharAoExcluirLista) throw new Error('Falha ao excluir a lista');
        dados.listas = dados.listas.filter(lista => lista.id !== id);
      } else {
        assert.fail(consulta);
      }
      return [{ affectedRows: 1 }];
    }
  };
  const pool = {
    async getConnection() { return db; },
    async query(sql) {
      assert.match(sql, /CREATE TABLE IF NOT EXISTS|SHOW COLUMNS/);
      assert.ok(!eventos.includes('iniciar'));
      return [[{ Field: 'id_destinatario' }]];
    }
  };
  const MaterialOS = carregar('models/materialOS.model', {
    '../config/db': pool,
    './notificacoes.model': carregar('models/notificacoes.model', { '../config/db': pool }),
    './material-separacao.model': carregar('models/material-separacao.model', { '../config/db': pool })
  });
  const servico = carregar('services/material.service', {
    '../models/materialOS.model': MaterialOS,
    '../models/material.model': {
      async recalcularValorOrcamentoVariacao(id) {
        assert.equal(eventos.at(-1), 'liberar');
        recalculos.push(id);
      }
    },
    './material-lista-permissoes.service': {},
    path: require('node:path'),
    '../config/supabase': {}
  });
  return { excluir: servico.deletarListaOS, inicial, get dados() { return dados; }, eventos, recalculos };
}

test('exclui a lista com materiais e vínculos, mantendo outra lista da mesma OS e seu catálogo compartilhado', async () => {
  const c = cenario();
  assert.equal(await c.excluir('8'), true);
  assert.deepEqual(c.dados, {
    listas: c.inicial.listas.slice(1),
    itens: [c.inicial.itens[2]],
    cotacoes: [c.inicial.cotacoes[2]],
    separacoes: [80],
    historico: [75, 80],
    avisos: [c.inicial.avisos[1]],
    lidas: [20]
  });
  assert.deepEqual(c.eventos, ['iniciar', 'confirmar', 'liberar']);
  assert.deepEqual(c.recalculos, [15]);
});

test('aceita lista vazia e uma segunda exclusão do mesmo ID não afeta outros registros', async () => {
  const c = cenario();
  assert.equal(await c.excluir(75), true);
  const resultado = structuredClone(c.dados);
  assert.equal(await c.excluir(75), false);
  assert.deepEqual(c.dados, resultado);
  assert.equal(c.dados.listas.some(lista => lista.id === 75), false);
  assert.equal(c.dados.historico.includes(75), false);
  assert.deepEqual(c.recalculos, []);
});

test('falha no fim da exclusão reverte itens, cotações, histórico e notificações juntos', async () => {
  const c = cenario(true);
  await assert.rejects(c.excluir(8), /Falha ao excluir a lista/);
  assert.deepEqual(c.dados, c.inicial);
  assert.deepEqual(c.eventos, ['iniciar', 'reverter', 'liberar']);
  assert.deepEqual(c.recalculos, []);
});

test('novos itens e cotações exigem que o registro pai ainda exista', async () => {
  const chamadas = [];
  const pool = {
    async query(sql, params) {
      if (sql.trimStart().startsWith('SHOW COLUMNS')) return [[{ Field: 'existe', Null: 'YES' }]];
      chamadas.push({ sql, params });
      return [{ affectedRows: 0 }];
    }
  };
  const material = carregar('models/materialOS.model', { '../config/db': pool });
  const fornecedor = carregar('models/materialFornecedor.model', { '../config/db': pool });
  await assert.rejects(material.createMaterialOS({ id_os: 2950, id_lista: 8, id_variacao: 15, quantidade: 2 }), /Lista de materiais não encontrada/);
  await assert.rejects(fornecedor.addFornecedor({ id_material_os: 102, id_fornecedor: 3, valor: 5, quantidade: 2 }), /Material da OS não encontrado/);
  assert.match(chamadas[0].sql, /FROM tb_materiais_listas WHERE id = \? AND ativo = 1 LOCK IN SHARE MODE/);
  assert.equal(chamadas[0].params.at(-1), 8);
  assert.match(chamadas[1].sql, /FROM tb_materiais_os\s+WHERE id = \?\s+LOCK IN SHARE MODE/);
  assert.equal(chamadas[1].params.at(-1), 102);
});
