export const SETORES_FLUXO = [
  { id: 'orcamento', nome: 'Orçamento', icone: 'fa-calculator', x: 14, y: 19, detalhe: 'Levantamento e custos' },
  { id: 'engenharia', nome: 'Engenharia', icone: 'fa-compass-drafting', x: 50, y: 19, detalhe: 'Especificação de materiais' },
  { id: 'compras', nome: 'Compras', icone: 'fa-cart-shopping', x: 86, y: 19, detalhe: 'Cotação e aquisição' },
  { id: 'estoque', nome: 'Estoque', icone: 'fa-warehouse', x: 32, y: 73, detalhe: 'Disponibilidade e separação' },
  { id: 'finalizado', nome: 'Baia', icone: 'fa-boxes-stacked', x: 84, y: 73, detalhe: 'Listas finalizadas' }
];

export const LIMITES_FLUXO = { atencao: 3, critico: 7, capacidade: 10 };

export function corCaixaLista(item) {
  const prioridade = String(item.prioridade || 'normal').trim().toLowerCase();
  return prioridade === 'urgente' ? 'var(--mf-box-urgente)' : 'var(--mf-box-normal)';
}

export function tamanhoCaixaLista(item, modoTV = false) {
  const itens = Math.max(0, Number(item?.itens) || 0);
  return (itens > 25 ? 37 : itens > 10 ? 32 : 27) + (modoTV ? 5 : 0);
}

export function suavizarConexao(desenho, largura, altura, raio = 8) {
  if (!largura || !altura) return desenho;
  const pontos = [];
  let x = 0, y = 0;
  for (const comando of desenho.matchAll(/([MHV])([^MHV]+)/g)) {
    const valores = comando[2].trim().split(/[ ,]+/).map(Number);
    if (comando[1] === 'M') [x, y] = valores;
    else if (comando[1] === 'H') x = valores[0];
    else y = valores[0];
    const ponto = { x: x * largura / 1000, y: y * altura / 460 };
    if (!pontos.length || Math.hypot(ponto.x - pontos.at(-1).x, ponto.y - pontos.at(-1).y) > .001) pontos.push(ponto);
  }
  if (pontos.length < 2) return desenho;
  const coordenada = p => `${p.x / largura * 1000} ${p.y / altura * 460}`;
  let resultado = `M${coordenada(pontos[0])}`;
  for (let i = 1; i < pontos.length - 1; i++) {
    const a = pontos[i - 1], b = pontos[i], c = pontos[i + 1];
    const entrada = Math.hypot(b.x - a.x, b.y - a.y), saida = Math.hypot(c.x - b.x, c.y - b.y);
    const r = Math.min(raio, entrada / 2, saida / 2);
    const antes = { x: b.x + (a.x - b.x) * r / entrada, y: b.y + (a.y - b.y) * r / entrada };
    const depois = { x: b.x + (c.x - b.x) * r / saida, y: b.y + (c.y - b.y) * r / saida };
    resultado += `L${coordenada(antes)}Q${coordenada(b)} ${coordenada(depois)}`;
  }
  return resultado + `L${coordenada(pontos.at(-1))}`;
}

export const CONEXOES_FLUXO = [
  ['orcamento', 'engenharia', 'M206 87H434'],
  ['orcamento', 'estoque', 'M140 153V231H290V270'],
  ['engenharia', 'estoque', 'M500 153V224H350V270'],
  ['engenharia', 'compras', 'M566 87H794'],
  ['estoque', 'compras', 'M386 336H630V121H794'],
  ['compras', 'estoque', 'M794 157H680V372H386'],
  ['compras', 'finalizado', 'M890 146V250H840V270']
];

export function rotaEntreSetores(origem, destino) {
  const direta = CONEXOES_FLUXO.find(([a, b]) => a === origem && b === destino);
  if (direta) return { chave: `${direta[0]}-${direta[1]}`, reversa: false };
  const volta = CONEXOES_FLUXO.find(([a, b]) => a === destino && b === origem);
  return volta ? { chave: `${volta[0]}-${volta[1]}`, reversa: true } : null;
}

export function planejarMovimento(origem, destino) {
  if (origem === destino) return [];
  const direta = rotaEntreSetores(origem, destino);
  if (direta) return [direta];
  const fila = [{ setor: origem, rotas: [] }], visitados = new Set([origem]);
  while (fila.length) {
    const atual = fila.shift();
    for (const setor of SETORES_FLUXO) {
      if (visitados.has(setor.id)) continue;
      const rota = rotaEntreSetores(atual.setor, setor.id);
      if (!rota) continue;
      const rotas = [...atual.rotas, rota];
      if (setor.id === destino) return rotas;
      visitados.add(setor.id);
      fila.push({ setor: setor.id, rotas });
    }
  }
  return [];
}

export function posicaoFilaEsteira(indice, comprimento, espaco = 38) {
  const tamanho = Math.max(1, comprimento);
  const margem = Math.min(44, tamanho * .25);
  const capacidade = Math.max(1, Math.floor((tamanho * .88 - margem) / espaco) + 1);
  const linha = Math.floor(indice / capacidade);
  const distancia = Math.max(tamanho * .12, tamanho - margem - indice % capacidade * espaco);
  return {
    fracao: Math.min(1, distancia / tamanho),
    faixa: linha === 0 ? 0 : (linha % 2 ? 1 : -1) * Math.ceil(linha / 2) * Math.max(34, espaco)
  };
}

export function posicaoCaixaBaia(indice, total, largura, altura, espaco = 38, tamanhoMaximo = 32) {
  const utilW = Math.max(1, largura - 16), utilH = Math.max(1, altura - 16);
  let passo = Math.min(espaco, utilW, utilH);
  let colunas = Math.max(1, Math.floor(utilW / passo));
  while (Math.ceil(Math.max(1, total) / colunas) * passo > utilH && passo > 2) {
    passo *= .95;
    colunas = Math.max(1, Math.floor(utilW / passo));
  }
  return { x: 8 + passo * (.5 + indice % colunas), y: altura - 8 - passo * (.5 + Math.floor(indice / colunas)), tamanho: Math.max(2, Math.min(tamanhoMaximo, passo - 5)) };
}

export function normalizarLimites(valor = {}) {
  valor = valor || {};
  const inteiro = (n, padrao, max) => Number.isFinite(Number(n)) ? Math.min(max, Math.max(1, Math.round(Number(n)))) : padrao;
  const atencao = inteiro(valor.atencao, 3, 364);
  return {
    atencao,
    critico: Math.max(atencao + 1, inteiro(valor.critico, 7, 365)),
    capacidade: inteiro(valor.capacidade, 10, 10000)
  };
}

const dia = valor => {
  const partes = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(valor || ''));
  return partes ? Date.UTC(Number(partes[1]), Number(partes[2]) - 1, Number(partes[3])) / 86400000 : null;
};

export function avaliarListaFluxo(item, limites, carga) {
  const dias = Math.max(0, Number(item.dias_no_estagio) || 0);
  if (item.status === 'orcamento') return { risco: 0, nivel: 'neutro', dias, restante: null, motivos: [], rotulo: 'Orçamento' };
  const tempo = dias < limites.atencao ? dias / limites.atencao * .4
    : .4 + (dias - limites.atencao) / (limites.critico - limites.atencao) * .6;
  const volume = Math.max(0, (carga / limites.capacidade - .5) * 2);
  const dataPrazo = Number(item.sem_prazo) === 1 || item.status === 'finalizado' ? null : dia(item.prazo);
  const hoje = dia(item.hoje);
  const restante = dataPrazo === null || hoje === null ? null : dataPrazo - hoje;
  const prazo = restante === null || restante > 2 ? 0 : restante < 0 ? 1 : restante === 0 ? .85 : .65;
  const risco = Math.max(0, Math.min(1, Math.max(tempo, volume, prazo)));
  const motivos = [];
  if (restante !== null && restante < 0) motivos.push(`Prazo vencido há ${-restante} dia(s)`);
  else if (restante !== null && restante <= 2) motivos.push(restante === 0 ? 'Prazo vence hoje' : `Prazo em ${restante} dia(s)`);
  if (dias >= limites.atencao) motivos.push(`${dias} dia(s) no setor`);
  if (carga >= Math.ceil(limites.capacidade * .75)) motivos.push(`Carga do setor: ${carga}/${limites.capacidade} listas`);
  const nivel = risco >= .8 ? 'critico' : risco >= .4 ? 'atencao' : 'ok';
  return { risco, nivel, dias, restante, motivos, rotulo: nivel === 'critico' ? 'Crítico' : nivel === 'atencao' ? 'Atenção' : 'Em dia' };
}

export function resumirFluxo(listas, limites) {
  return SETORES_FLUXO.map(setor => {
    const itens = listas.filter(lista => lista.status === setor.id);
    const avaliados = itens.map(item => ({ ...item, alerta: avaliarListaFluxo(item, limites, itens.length) }));
    return { ...setor, listas: avaliados, total: itens.length, os: new Set(itens.map(i => String(i.id_os))).size,
      risco: avaliados.reduce((maior, i) => Math.max(maior, i.alerta.risco), 0),
      criticas: avaliados.filter(i => i.alerta.nivel === 'critico').length,
      maiorEspera: avaliados.reduce((maior, i) => Math.max(maior, i.alerta.dias), 0) };
  });
}

export function corFluxo(risco) {
  return `hsl(${Math.round(135 * (1 - Math.max(0, Math.min(1, risco))))} 48% var(--mf-signal-light, 45%))`;
}
