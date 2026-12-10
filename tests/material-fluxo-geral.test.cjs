const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const codigo = fs.readFileSync('public/client/js/utils/material/fluxo-geral.js', 'utf8').replace(/export /g, '');
const contexto = vm.createContext({});
vm.runInContext(codigo, contexto);
const limites = contexto.normalizarLimites();
const lista = extra => ({ id: 1, id_os: 100, status: 'engenharia', hoje: '2026-11-24', dias_no_estagio: 0, sem_prazo: 1, ...extra });

test('somente caixas urgentes sao vermelhas, inclusive sem prazo; demais sao cinzas', () => {
  for (const prioridade of ['normal', 'baixa', 'alta', 'urgente']) {
    const comPrazo = { prioridade, prazo: '2026-12-01', sem_prazo: 0 };
    const cor = prioridade === 'urgente' ? 'var(--mf-box-urgente)' : 'var(--mf-box-normal)';
    assert.equal(contexto.corCaixaLista(comPrazo), cor);
    assert.equal(contexto.corCaixaLista({ ...comPrazo, sem_prazo: 1 }), cor);
    assert.equal(contexto.corCaixaLista({ ...comPrazo, prazo: null }), cor);
  }
});

test('caixas possuem tres tamanhos por numero de itens, independentemente da quantidade', () => {
  for (const [itens, tamanho] of [[0, 27], [10, 27], [11, 32], [25, 32], [26, 37], [1000, 37]]) {
    assert.equal(contexto.tamanhoCaixaLista({ itens, quantidade: 999999 }), tamanho);
    assert.equal(contexto.tamanhoCaixaLista({ itens, quantidade: 1 }, true), tamanho + 5);
  }
  const fila = Array.from({ length: 40 }, (_, i) => contexto.posicaoFilaEsteira(i, 300, 45));
  for (let i = 0; i < fila.length; i++) for (let j = i + 1; j < fila.length; j++) {
    assert.ok(Math.hypot((fila[i].fracao - fila[j].fracao) * 300, fila[i].faixa - fila[j].faixa) >= 37);
  }
});

test('conexoes arredondam cantos mantendo extremos e limitando curva em trechos curtos', () => {
  assert.equal(contexto.suavizarConexao('M0 0H100V100', 1000, 460), 'M0 0L92 0Q100 0 100 8L100 100');
  const curto = contexto.suavizarConexao('M0 0H4V4', 1000, 460);
  assert.equal(curto, 'M0 0L2 0Q4 0 4 2L4 4');
  assert.equal(contexto.suavizarConexao('M0 0H0V100', 1000, 460), 'M0 0L0 100');
});

test('lista sem prazo permanece verde quando recente e com pouca carga', () => {
  assert.equal(contexto.avaliarListaFluxo(lista({ prazo: '2020-01-01' }), limites, 1).nivel, 'ok');
});

test('tempo parado gera atencao e critico nos limites definidos', () => {
  assert.equal(contexto.avaliarListaFluxo(lista({ dias_no_estagio: 3 }), limites, 1).nivel, 'atencao');
  assert.equal(contexto.avaliarListaFluxo(lista({ dias_no_estagio: 7 }), limites, 1).nivel, 'critico');
});

test('prazo vencido prevalece sobre idade e carga baixas', () => {
  const alerta = contexto.avaliarListaFluxo(lista({ sem_prazo: 0, prazo: '2026-11-23' }), limites, 1);
  assert.equal(alerta.nivel, 'critico');
  assert.equal(alerta.restante, -1);
  assert.match(alerta.motivos.join(' '), /vencido/);
  assert.equal(contexto.avaliarListaFluxo(lista({ sem_prazo: 0, prazo: '2026-11-26' }), limites, 1).nivel, 'atencao');
});

test('sobrecarga sinaliza o setor mesmo com listas recentes', () => {
  const alerta = contexto.avaliarListaFluxo(lista({}), limites, 10);
  assert.equal(alerta.nivel, 'critico');
  assert.match(alerta.motivos.join(' '), /10\/10/);
});

test('baia ignora prazo de lista finalizada mas considera material parado', () => {
  assert.equal(contexto.avaliarListaFluxo(lista({ status: 'finalizado', sem_prazo: 0, prazo: '2026-11-01' }), limites, 1).nivel, 'ok');
  assert.equal(contexto.avaliarListaFluxo(lista({ status: 'finalizado', dias_no_estagio: 8 }), limites, 1).nivel, 'critico');
});

test('resumo inclui todas as listas e conta uma mesma OS em setores diferentes', () => {
  const listas = Array.from({ length: 25 }, (_, i) => lista({ id: i + 1, id_os: i % 2 ? 100 : 101 }));
  listas.push(lista({ id: 26, status: 'compras' }));
  const resumo = contexto.resumirFluxo(listas, limites);
  const engenharia = resumo.find(s => s.id === 'engenharia');
  assert.equal(engenharia.total, 25);
  assert.equal(engenharia.os, 2);
  assert.equal(engenharia.criticas, 25);
  assert.equal(resumo.find(s => s.id === 'compras').total, 1);
  assert.equal(resumo.reduce((n, s) => n + s.total, 0), 26);
});

test('limites invalidos sao normalizados sem divisao por zero', () => {
  const normalizado = contexto.normalizarLimites({ atencao: 0, critico: -1, capacidade: 0 });
  assert.equal(normalizado.atencao, 1);
  assert.equal(normalizado.critico, 2);
  assert.equal(normalizado.capacidade, 1);
  assert.equal(contexto.normalizarLimites(null).critico, 7);
});

test('ida e volta Estoque Compras usam corredores distintos', () => {
  const ida = contexto.rotaEntreSetores('estoque', 'compras');
  const volta = contexto.rotaEntreSetores('compras', 'estoque');
  assert.equal(ida.chave, 'estoque-compras');
  assert.equal(volta.chave, 'compras-estoque');
  assert.equal(ida.reversa, false);
  assert.equal(volta.reversa, false);
});

test('retorno de Engenharia ao Orcamento percorre a conexao no sentido inverso', () => {
  const plano = contexto.planejarMovimento('engenharia', 'orcamento');
  assert.equal(plano.length, 1);
  assert.equal(plano[0].chave, 'orcamento-engenharia');
  assert.equal(plano[0].reversa, true);
});

test('mudancas em varios estagios seguem conexoes existentes sem inventar trajetos', () => {
  assert.equal(contexto.planejarMovimento('orcamento', 'finalizado').length, 3);
  assert.equal(contexto.planejarMovimento('estoque', 'estoque').length, 0);
  assert.equal(contexto.rotaEntreSetores(null, 'estoque'), null);
  assert.equal(contexto.planejarMovimento('desconhecido', 'estoque').length, 0);
});

test('esteira acumula as primeiras caixas junto ao destino com espacamento constante', () => {
  const primeira = contexto.posicaoFilaEsteira(0, 1000);
  const segunda = contexto.posicaoFilaEsteira(1, 1000);
  const terceira = contexto.posicaoFilaEsteira(2, 1000);
  assert.equal(primeira.fracao, .956);
  assert.ok(Math.abs((primeira.fracao - segunda.fracao) * 1000 - 38) < .01);
  assert.ok(Math.abs((segunda.fracao - terceira.fracao) * 1000 - 38) < .01);
  assert.equal(primeira.faixa, 0);
});

test('fila cheia usa faixas laterais e mantem todas as caixas dentro da rota', () => {
  const posicoes = Array.from({ length: 40 }, (_, i) => contexto.posicaoFilaEsteira(i, 200));
  assert.ok(posicoes.every(p => p.fracao >= .12 && p.fracao <= 1));
  assert.ok(posicoes.some(p => p.faixa !== 0));
  assert.equal(new Set(posicoes.map(p => `${p.fracao}:${p.faixa}`)).size, 40);
});

test('Orcamento permanece neutro mesmo vencido, antigo e com muitas listas', () => {
  const alerta = contexto.avaliarListaFluxo(lista({ status: 'orcamento', dias_no_estagio: 100, sem_prazo: 0, prazo: '2026-01-01' }), limites, 100);
  assert.equal(alerta.nivel, 'neutro');
  assert.equal(alerta.risco, 0);
  assert.equal(alerta.motivos.length, 0);
});

test('caixas da Baia se agrupam dentro do retangulo sem sobreposicao', () => {
  for (const total of [1, 8, 50]) {
    const posicoes = Array.from({ length: total }, (_, i) => contexto.posicaoCaixaBaia(i, total, 210, 110));
    for (const p of posicoes) {
      assert.ok(p.x - p.tamanho / 2 >= 0 && p.x + p.tamanho / 2 <= 210);
      assert.ok(p.y - p.tamanho / 2 >= 0 && p.y + p.tamanho / 2 <= 110);
    }
    for (let a = 0; a < total; a++) for (let b = a + 1; b < total; b++) {
      assert.ok(Math.abs(posicoes[a].x - posicoes[b].x) >= posicoes[a].tamanho || Math.abs(posicoes[a].y - posicoes[b].y) >= posicoes[a].tamanho);
    }
  }
});
