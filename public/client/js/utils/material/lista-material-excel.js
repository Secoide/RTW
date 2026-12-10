// Planilha Open XML gerada dos dados salvos, sem copiar elementos da interface.
const encoder = new TextEncoder();
const xml = valor => String(valor ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').slice(0, 32767)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
const texto = valor => valor == null || String(valor).trim() === '-' ? '' : String(valor).trim();
const coluna = indice => String.fromCharCode(65 + indice);

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

// ZIP sem compressão: compatível com Excel/LibreOffice e sem dependências externas.
function zip(arquivos) {
  const locais = [], centrais = [];
  let offset = 0, tamanhoCentral = 0;
  for (const [nome, conteudo] of Object.entries(arquivos)) {
    const nomeBytes = encoder.encode(nome), dados = encoder.encode(conteudo), crc = crc32(dados);
    const local = new Uint8Array(30 + nomeBytes.length), lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, 20, true); lv.setUint16(6, 0x0800, true);
    lv.setUint16(12, 33, true); lv.setUint32(14, crc, true);
    lv.setUint32(18, dados.length, true); lv.setUint32(22, dados.length, true); lv.setUint16(26, nomeBytes.length, true);
    local.set(nomeBytes, 30);
    const central = new Uint8Array(46 + nomeBytes.length), cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true); cv.setUint16(14, 33, true); cv.setUint32(16, crc, true);
    cv.setUint32(20, dados.length, true); cv.setUint32(24, dados.length, true); cv.setUint16(28, nomeBytes.length, true);
    cv.setUint32(42, offset, true); central.set(nomeBytes, 46);
    locais.push(local, dados); centrais.push(central);
    offset += local.length + dados.length; tamanhoCentral += central.length;
  }
  const fim = new Uint8Array(22), fv = new DataView(fim.buffer);
  fv.setUint32(0, 0x06054b50, true); fv.setUint16(8, centrais.length, true); fv.setUint16(10, centrais.length, true);
  fv.setUint32(12, tamanhoCentral, true); fv.setUint32(16, offset, true);
  const resultado = new Uint8Array(offset + tamanhoCentral + fim.length);
  let posicao = 0;
  for (const parte of [...locais, ...centrais, fim]) { resultado.set(parte, posicao); posicao += parte.length; }
  return resultado;
}

function atributos(item) {
  const valores = item.atributos_descritivos || item.atributos;
  if (!valores) return '';
  if (typeof valores === 'object') return Object.entries(valores).map(([chave, valor]) => `${chave}: ${valor}`).join(' | ');
  return texto(valores);
}

export function dadosPlanilhaMateriais(itens) {
  const linhas = itens.map(item => ({
    categoria: texto(item.categoria), material: texto(item.nome || item.material_livre_descricao) || 'Material específico',
    especificacoes: atributos(item), codigo: texto(item.codigo), fabricante: texto(item.fabricante),
    quantidade: item.quantidade == null || item.quantidade === '' || !Number.isFinite(Number(item.quantidade)) ? null : Number(item.quantidade),
    unidade: texto(item.unidade), observacao: texto(item.observacao)
  }));
  const colunas = [
    { chave: 'categoria', nome: 'Categoria', largura: 21 },
    { chave: 'quantidade', nome: 'Qtde', largura: 10, obrigatoria: true },
    { chave: 'unidade', nome: 'Und', largura: 8, obrigatoria: true },
    { chave: 'material', nome: 'Material', largura: 36, obrigatoria: true },
    { chave: 'especificacoes', nome: 'Especificações', largura: 44 },
    { chave: 'codigo', nome: 'Código', largura: 23 },
    { chave: 'fabricante', nome: 'Fabricante', largura: 21 },
    { chave: 'observacao', nome: 'Observação', largura: 38 }
  ].filter(col => col.obrigatoria || linhas.some(item => item[col.chave] !== ''));
  return { linhas, colunas };
}

export function criarPlanilhaMateriais(itens, contexto = {}) {
  if (!itens.length) throw new Error('Nenhum material salvo encontrado para exportar com os filtros atuais.');
  if (itens.length > 1048570) throw new Error('A lista excede o limite de linhas do Excel.');
  const { linhas, colunas } = dadosPlanilhaMateriais(itens);
  const ultimaColuna = coluna(colunas.length - 1), ultimaLinha = linhas.length + 5;
  const celula = (ref, valor, estilo) => typeof valor === 'number'
    ? `<c r="${ref}" s="${estilo}" t="n"><v>${valor}</v></c>`
    : `<c r="${ref}" s="${estilo}" t="inlineStr"><is><t xml:space="preserve">${xml(valor)}</t></is></c>`;
  const titulo = contexto.titulo || 'Lista de materiais';
  const subtitulo = [contexto.os ? `OS ${contexto.os}` : '', texto(contexto.descricaoOS)].filter(Boolean).join(' — ');
  const data = contexto.data instanceof Date ? contexto.data : new Date();
  const cabecalho = `<row r="1" ht="28" customHeight="1">${celula('A1', titulo, 1)}</row>
    <row r="2" ht="24" customHeight="1">${celula('A2', subtitulo, 1)}</row>
    <row r="3" ht="20" customHeight="1">${celula('A3', `${linhas.length} materiais · Exportado em ${data.toLocaleDateString('pt-BR')}`, 2)}</row>
    <row r="4" ht="8" customHeight="1"/>
    <row r="5" ht="26" customHeight="1">${colunas.map((col, i) => celula(`${coluna(i)}5`, col.nome, 3)).join('')}</row>`;
  const corpo = linhas.map((item, index) => {
    const row = index + 6;
    const altura = Math.max(15, ...colunas.map(col => String(item[col.chave] ?? '').split('\n').reduce((total, linha) => total + Math.max(1, Math.ceil(linha.length / Math.max(8, col.largura - 3))), 0) * 12 + 3));
    return `<row r="${row}" ht="${Math.min(409, altura)}" customHeight="1">${colunas.map((col, i) =>
      celula(`${coluna(i)}${row}`, item[col.chave], col.chave === 'quantidade' ? (Number.isInteger(item.quantidade) ? 6 : 8) + index % 2 : col.chave === 'especificacoes' ? 10 + index % 2 : index % 2 ? 5 : 4)).join('')}</row>`;
  }).join('');
  const ns = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const declaracao = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const worksheet = `${declaracao}<worksheet xmlns="${ns}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="A1:${ultimaColuna}${ultimaLinha}"/>
    <sheetViews><sheetView workbookViewId="0" showGridLines="0"><pane ySplit="5" topLeftCell="A6" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
    <sheetFormatPr defaultRowHeight="15"/><cols>${colunas.map((col, i) => `<col min="${i + 1}" max="${i + 1}" width="${col.largura}" customWidth="1"/>`).join('')}</cols>
    <sheetData>${cabecalho}${corpo}</sheetData><autoFilter ref="A5:${ultimaColuna}${ultimaLinha}"/>
    <mergeCells count="3"><mergeCell ref="A1:${ultimaColuna}1"/><mergeCell ref="A2:${ultimaColuna}2"/><mergeCell ref="A3:${ultimaColuna}3"/></mergeCells>
    <pageMargins left="0.3" right="0.3" top="0.4" bottom="0.4" header="0.2" footer="0.2"/>
    <pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>`;
  const estilo = (font, fill, numFmt = 0) => `<xf numFmtId="${numFmt}" fontId="${font}" fillId="${fill}" borderId="0" xfId="0" applyAlignment="1" applyFill="1" applyFont="1"${numFmt ? ' applyNumberFormat="1"' : ''}><alignment vertical="center" horizontal="${numFmt === 164 || numFmt === 3 ? 'right' : 'left'}" indent="${numFmt === 164 || numFmt === 3 ? 1 : 0}" wrapText="1"/></xf>`;
  const styles = `${declaracao}<styleSheet xmlns="${ns}"><numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0.######"/></numFmts>
    <fonts count="5"><font><sz val="10"/><name val="Arial"/><color rgb="FF252525"/></font><font><b/><sz val="11"/><name val="Arial"/><color rgb="FF000000"/></font><font><sz val="10"/><name val="Arial"/><color rgb="FF626C74"/></font><font><b/><sz val="10"/><name val="Arial"/><color rgb="FFFFFFFF"/></font><font><sz val="9"/><name val="Arial"/><color rgb="FF252525"/></font></fonts>
    <fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF245C85"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF1F4F6"/><bgColor indexed="64"/></patternFill></fill></fills>
    <borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
    <cellXfs count="12">${estilo(0, 0)}${estilo(1, 0)}${estilo(2, 0)}${estilo(3, 2)}${estilo(0, 0, 49)}${estilo(0, 3, 49)}${estilo(0, 0, 3)}${estilo(0, 3, 3)}${estilo(0, 0, 164)}${estilo(0, 3, 164)}${estilo(4, 0, 49)}${estilo(4, 3, 49)}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
  return zip({
    '[Content_Types].xml': `${declaracao}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
    '_rels/.rels': `${declaracao}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `${declaracao}<workbook xmlns="${ns}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView/></bookViews><sheets><sheet name="Materiais" sheetId="1" r:id="rId1"/></sheets><definedNames><definedName name="_xlnm.Print_Titles" localSheetId="0">'Materiais'!$5:$5</definedName><definedName name="_xlnm.Print_Area" localSheetId="0">'Materiais'!$A$1:$${ultimaColuna}$${ultimaLinha}</definedName></definedNames></workbook>`,
    'xl/_rels/workbook.xml.rels': `${declaracao}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': styles,
    'xl/worksheets/sheet1.xml': worksheet
  });
}

export function baixarPlanilhaMateriais(itens, contexto) {
  const bytes = criarPlanilhaMateriais(itens, contexto);
  const data = new Date();
  const hoje = `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, '0')}-${String(data.getDate()).padStart(2, '0')}`;
  const nome = String(contexto.titulo || 'Materiais').normalize('NFD').replace(/\p{M}/gu, '').replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 100);
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const link = document.createElement('a');
  link.href = url; link.download = `OS_${String(contexto.os || '').replace(/\D/g, '')}_${nome}_${hoje}.xlsx`;
  document.body.appendChild(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
