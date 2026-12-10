const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const contexto = vm.createContext({ TextEncoder, Date });
vm.runInContext(fs.readFileSync('public/client/js/utils/material/lista-material-excel.js', 'utf8').replace(/export /g, ''), contexto);

function arquivos(bytes) {
  const buffer = Buffer.from(bytes), entradas = {};
  let pos = 0;
  while (buffer.readUInt32LE(pos) === 0x04034b50) {
    const tamanho = buffer.readUInt32LE(pos + 18), nome = buffer.readUInt16LE(pos + 26), extra = buffer.readUInt16LE(pos + 28);
    const inicio = pos + 30 + nome + extra;
    entradas[buffer.subarray(pos + 30, pos + 30 + nome).toString()] = buffer.subarray(inicio, inicio + tamanho).toString();
    pos = inicio + tamanho;
  }
  assert.equal(buffer.readUInt32LE(pos), 0x02014b50);
  assert.equal(buffer.readUInt32LE(buffer.length - 22), 0x06054b50);
  return entradas;
}

test('exportacao inclui apenas dados pertinentes e preserva codigos textuais e quantidade numerica', () => {
  const itens = [{ id: 195, nome: 'Barra de cobre', atributos: 'Cobre | 3m', codigo: '00195', fabricante: 'Fabricante', quantidade: '2.50', unidade: 'pc', imagem: 'foto.png', quantidade_comprada: 1 }];
  const dados = contexto.dadosPlanilhaMateriais(itens);
  assert.equal(dados.linhas[0].quantidade, 2.5);
  assert.equal(dados.linhas[0].codigo, '00195');
  const nomes = Array.from(dados.colunas, col => col.nome);
  assert.ok(nomes.indexOf('Qtde') < nomes.indexOf('Und'));
  assert.ok(nomes.indexOf('Und') < nomes.indexOf('Material'));
  assert.equal(nomes.includes('Quantidade') || nomes.includes('Unidade'), false);
  assert.equal(dados.colunas.some(col => ['id', 'imagem', 'acoes', 'quantidade_comprada'].includes(col.chave)), false);
  assert.equal(dados.colunas.some(col => col.chave === 'observacao'), false);
  const zip = arquivos(contexto.criarPlanilhaMateriais(itens, { titulo: 'Lista painel', os: 3141 }));
  const sheet = zip['xl/worksheets/sheet1.xml'];
  assert.match(sheet, /<v>2\.5<\/v>/);
  assert.match(sheet, /t="inlineStr"><is><t xml:space="preserve">00195<\/t>/);
  assert.match(sheet, /Lista painel/);
  assert.match(sheet, /OS 3141/);
  assert.match(sheet, /autoFilter ref="A5:F6"/);
  assert.match(sheet, /ySplit="5"/);
  assert.doesNotMatch(sheet, /<img|<input|<button|foto\.png|Ações|Separação/);
});

test('planilha preserva materiais especificos e trata caracteres e formulas como texto', () => {
  const zip = arquivos(contexto.criarPlanilhaMateriais([{ material_livre_descricao: '=Texto & <material>', quantidade: 1, unidade: 'un', observacao: 'Instalar\nConferir' }]));
  const sheet = zip['xl/worksheets/sheet1.xml'];
  assert.match(sheet, /=Texto &amp; &lt;material&gt;/);
  assert.match(sheet, /Observação/);
  assert.doesNotMatch(sheet, /<f[ >]/);
  assert.match(sheet, /orientation="landscape"/);
  assert.equal(Object.keys(zip).length, 6);
});

test('exportacao vazia informa que nao ha dados, sem exportar outros materiais', () => {
  assert.throws(() => contexto.criarPlanilhaMateriais([]), /Nenhum material salvo/);
});

test('especificacoes usam nome e valor de cada atributo em vez de valores soltos', () => {
  const dados = contexto.dadosPlanilhaMateriais([
    { nome: 'Canaleta', atributos: '80mm | 2m | PVC', atributos_descritivos: 'Altura: 80mm | Comprimento: 2m | Material: PVC', quantidade: 2 },
    { nome: 'Cabo', atributos: { Bitola: '2,5mm²', Cor: 'Azul' }, quantidade: 1 }
  ]);
  assert.equal(dados.linhas[0].especificacoes, 'Altura: 80mm | Comprimento: 2m | Material: PVC');
  assert.equal(dados.linhas[1].especificacoes, 'Bitola: 2,5mm² | Cor: Azul');
});
