import { aplicarPermissoes, podeAcaoCalibracoes, recarregarPermissoesDinamicas } from '../state/role.js';

const API = '/api/calibracoes';
const PERMISSAO_POR_ACAO = {
  novo: 'adicionar', importar: 'adicionar', certificado: 'adicionar',
  editar: 'editar', 'editar-cert': 'editar', compartilhar: 'editar', revogar: 'editar',
  'revogar-atual': 'editar', copiar: 'editar', 'baixar-qr': 'editar',
  'remover-equipamento': 'excluir', 'remover-cert': 'excluir',
  'imprimir-calendario': 'exportar'
};
const LABELS = {regular:'Em dia',vencida:'Vencida',proxima:'Vence em até 30 dias',pendente:'Sem validade',arquivado:'Arquivado'};
const esc = v => String(v ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const dia = v => String(v || '').slice(0,10);
const hoje = () => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).map(p=>[p.type,p.value])); return p.year+'-'+p.month+'-'+p.day; };
const formatar = v => v ? dia(v).split('-').reverse().join('/') : 'Não informada';
const diasEntre = (inicio, fim) => Math.round((Date.parse(dia(fim)+'T00:00:00Z')-Date.parse(dia(inicio)+'T00:00:00Z'))/86400000);
const DIAS_ALERTA_VALIDADE = 30;
export function proximaCalibracao(valor) {
  const [ano,mes,data] = dia(valor).split('-').map(Number);if(!ano || !mes || !data)return null;
  const limite = new Date(Date.UTC(ano+1,mes,0)).getUTCDate();return String(ano+1)+'-'+String(mes).padStart(2,'0')+'-'+String(Math.min(data,limite)).padStart(2,'0');
}
export function vencimentoCertificado(c) {
  return c?.data_recalibracao?dia(c.data_recalibracao):proximaCalibracao(c?.data_calibracao);
}
export function situacaoEquipamento(e,dataHoje = hoje()) {
  if (!Number(e.ativo)) return {status:'arquivado',atual:null};
  const atual = [...(e.historico || [])].map(c=>({...c,data_recalibracao:vencimentoCertificado(c)})).filter(c=>dia(c.data_calibracao) <= dataHoje).sort((a,b)=>dia(b.data_calibracao).localeCompare(dia(a.data_calibracao)) || String(b.criado_em || '').localeCompare(String(a.criado_em || '')) || String(b.id).localeCompare(String(a.id)))[0];
  if (!atual?.data_recalibracao) return {status:'pendente',atual};
  const dias = diasEntre(dataHoje, atual.data_recalibracao);
  return {status:dias<0?'vencida':dias<=DIAS_ALERTA_VALIDADE?'proxima':'regular',atual,dias};
}

function renderBarraValidade({ status, atual, dias }) {
  const validade = diasEntre(atual?.data_calibracao, atual?.data_recalibracao);
  let preenchimento = '';
  let descricao = status === 'arquivado' ? 'Equipamento arquivado' : 'Sem data de vencimento';

  if (Number.isFinite(dias) && Number.isFinite(validade) && validade >= 0) {
    const percentual = dias <= 0 ? 100 : Math.min(100, Math.max(0, (1 - dias / validade) * 100));
    const matiz = dias <= DIAS_ALERTA_VALIDADE
      ? 42 * Math.max(0, dias) / DIAS_ALERTA_VALIDADE
      : 42 + 98 * Math.min(1, (dias - DIAS_ALERTA_VALIDADE) / DIAS_ALERTA_VALIDADE);
    const periodo = `${Math.abs(dias)} ${Math.abs(dias) === 1 ? 'dia' : 'dias'}`;
    descricao = dias === 0 ? 'Vence hoje' : dias < 0 ? `Vencida há ${periodo}` : `Vence em ${periodo}`;
    preenchimento = `<span style="width:${percentual.toFixed(2)}%;--cal-validade-matiz:${matiz.toFixed(2)}"></span>`;
  }

  return `<span class="cal-card-validade">
    <span class="cal-validade-resumo"><span>Validade</span><strong>${descricao}</strong></span>
    <span class="cal-validade-barra" title="${descricao}" aria-hidden="true">${preenchimento}</span>
  </span>`;
}

function renderCartaoEquipamento(e, s, selecionado, exemplo = false) {
  const tag = exemplo ? 'div' : 'button';
  const atributos = exemplo
    ? 'data-tour-example'
    : `type="button" data-cal-action="selecionar" data-id="${esc(e.id)}" aria-pressed="${e.id === selecionado}"`;
  const modelo = [esc(e.fabricante), e.modelo ? `<span class="cal-model">${esc(e.modelo)}</span>` : ''].filter(Boolean).join(' · ');
  const vencimento = s.atual?.data_recalibracao;
  return `<${tag} class="cal-equipment" data-status="${s.status}" ${atributos}>
    <span class="cal-card-top">
      <span class="cal-badge ${s.status}">${exemplo ? 'Exemplo do tour' : LABELS[s.status]}</span>
      ${e.codigo ? `<small class="cal-card-codigo">Cód. ${esc(e.codigo)}</small>` : ''}
    </span>
    <span class="cal-card-identidade">
      <span class="cal-drawing">${desenhoEquipamento(e.tipo, e.nome)}</span>
      <span class="cal-card-info">
        <strong>${esc(e.nome)}</strong>
        <small>${modelo || 'Modelo não informado'}</small>
      </span>
    </span>
    <span class="cal-card-metricas">
      <span class="cal-card-data"><b>${vencimento ? formatar(vencimento) : '—'}</b><small>Recalibrar</small></span>
      <span><b>${e.historico.length}</b><small>Registros</small></span>
    </span>
    <span class="cal-card-serie"><i class="fa-solid fa-barcode" aria-hidden="true"></i> Série: ${esc(e.numero_serie || 'Não informada')}</span>
    ${renderBarraValidade(s)}
  </${tag}>`;
}

export function desenhoEquipamento(tipo,nome='') {
  const nomeNormalizado=nome.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  // Corrige a representação de termômetros antigos classificados como resistência.
  if(tipo==='resistencia' && /termomet|termohigrom/.test(nomeNormalizado))tipo='temperatura';
  const corpo = '<rect x="18" y="27" width="44" height="64" rx="7"/><rect x="25" y="35" width="30" height="17" rx="2"/><path d="M29 45h4l3-5 4 9 3-5h8"/><circle cx="40" cy="68" r="9"/><path d="m40 68 5-6M27 84h5m16 0h5"/>';
  const desenhos = {
    multimetro:corpo+'<path d="M30 91v8q-20 7-19-10V60m39 31v10q18 5 18-10V60"/>',
    alicate:'<path d="M27 28c-17-25 38-25 25 0M27 28v10m25-10v10M39 7v16"/>'+corpo,
    energia:"<rect x=\"7\" y=\"30\" width=\"66\" height=\"54\" rx=\"5\"/><path d=\"M15 30v-8h50v8M17 84v6m46-6v6\"/><rect x=\"15\" y=\"39\" width=\"36\" height=\"25\" rx=\"2\"/><path d=\"M19 53q4-16 8 0t8 0t8 0M19 68h30\"/><circle cx=\"61\" cy=\"43\" r=\"3\"/><circle cx=\"61\" cy=\"54\" r=\"3\"/><circle cx=\"61\" cy=\"68\" r=\"4\"/><path d=\"M19 22V9m21 13V5m21 17V9\"/>",
    luximetro:"<rect x=\"6\" y=\"44\" width=\"37\" height=\"53\" rx=\"6\"/><rect x=\"12\" y=\"52\" width=\"25\" height=\"18\" rx=\"2\"/><circle cx=\"24\" cy=\"82\" r=\"5\"/><circle cx=\"59\" cy=\"25\" r=\"13\"/><circle cx=\"59\" cy=\"25\" r=\"7\"/><path d=\"M59 38v33q0 15-16 13M59 6V1m0 48v-5M40 25h-5m48 0h-5M45 11l-4-4m32 32 4 4M73 11l4-4\"/>",
    isolamento:"<rect x=\"7\" y=\"37\" width=\"66\" height=\"49\" rx=\"5\"/><path d=\"M20 37V23h40v14M14 86v5m52-5v5\"/><rect x=\"15\" y=\"46\" width=\"29\" height=\"17\" rx=\"2\"/><circle cx=\"58\" cy=\"55\" r=\"7\"/><path d=\"m26 67-5 8h7l-4 7M51 74h15M15 37V12m0 0h9M66 37V12h-9\"/>",
    resistencia:'<rect x="9" y="34" width="62" height="52" rx="6"/><rect x="18" y="43" width="29" height="17"/><circle cx="58" cy="52" r="6"/><path d="M20 75h40M18 34V19m22 15V14m22 20V19M13 19h10m12-5h10m12 5h10M31 56v-7q0-8 8-8t8 8v7"/>',
    termico:'<path d="M17 30h43l8 10v37H17zM30 77v22h16V77M17 42H8v23h9"/><circle cx="43" cy="52" r="16"/><circle cx="43" cy="52" r="9"/><path d="M28 26v-7m15 7V13m15 13v-7"/>',
    temperatura:"<rect x=\"7\" y=\"42\" width=\"37\" height=\"54\" rx=\"6\"/><rect x=\"13\" y=\"50\" width=\"25\" height=\"18\" rx=\"2\"/><circle cx=\"25\" cy=\"81\" r=\"5\"/><path d=\"M44 83h9q13 0 13-15V37M62 37h8V20h-8zM66 20V3\"/><path d=\"M17 59h12m-8-4v9\"/>",
    transformacao:'<rect x="7" y="34" width="66" height="54" rx="5"/><rect x="16" y="45" width="25" height="16"/><path d="M16 77h18m15-30v25m5-25v25m6-25v25M20 34V14h13m27 20V14H47M33 9v10m14-10v10"/>',
    tensao:'<path d="M33 40h14v57H33zM37 40V16h6v24M40 16V4M28 65h24M36 82h8"/><path d="m56 20 6 7-6 7m8-19 10 12-10 12"/>',
    fase:"<circle cx=\"40\" cy=\"60\" r=\"28\"/><circle cx=\"40\" cy=\"60\" r=\"17\"/><path d=\"m32 51 17 9-17 9zM22 38V15m18 17V8m18 30V15M17 15h10M35 8h10m8 7h10\"/><path d=\"M29 81h22\"/>",
    luva:'<path d="M27 99 22 70 8 48q-3-8 3-10 4-1 10 9l4 5V17q0-10 7-8v33-34q0-10 8-7v40-32q0-9 8-6v39-27q0-8 7-5l3 49 2 40zM26 84h33"/>',
    aterramento:'<path d="M12 19h16v9H12zM33 19h16v9H33zM54 19h16v9H54zM20 28v29q0 18 20 18t20-18V28M41 28v70m-14 0h28m-23 6h18m-13 6h8"/>',
    outro:corpo
  };
  return '<svg viewBox="0 0 80 116" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(desenhos[tipo] || corpo)+'</svg>';
}
const nomeCalendarioCalibracoes=nome=>String(nome || '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().replace(/\s+/g,' ').toLowerCase();
const MESES_CALIBRACAO = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
const MESES_ANTERIORES=5, MESES_SEGUINTES=6;
const MESES_VISIVEIS=MESES_ANTERIORES+1+MESES_SEGUINTES;
const indiceMes=data=>Number(data.slice(0,4))*12+Number(data.slice(5,7))-1;
const DIAS_NO_LABORATORIO = 30;
const NOTA_PRAZO_LABORATORIO = `Previsão de ${DIAS_NO_LABORATORIO} dias no laboratório.`;
const NOTA_SUGESTAO_RECALIBRACAO = `${NOTA_PRAZO_LABORATORIO} Nos grupos, confirme a reserva na empresa e aguarde o retorno antes do próximo envio.`;
const numeroDia = data => Date.parse(dia(data) + 'T00:00:00Z') / 86400000;
const dataDoDia = numero => new Date(numero * 86400000).toISOString().slice(0, 10);
const cicloRecalibracao = item => Number.isFinite(item.ciclo) ? item.ciclo : 365;
const intervaloRecalibracao = (a, b) => Math.max(DIAS_NO_LABORATORIO, Math.round(Math.min(cicloRecalibracao(a), cicloRecalibracao(b)) / 2));
const temCalibracaoAgendada = (e, dataHoje) => e.historico?.some(c => dia(c.data_calibracao) > dataHoje);
const notaPrazo = reserva => reserva ? NOTA_SUGESTAO_RECALIBRACAO : NOTA_PRAZO_LABORATORIO;
const identificarReserva = e => [e.nome, e.modelo, e.numero_serie ? `série ${e.numero_serie}` : e.codigo ? `cód. ${e.codigo}` : ''].filter(Boolean).join(' · ');

function descreverSugestaoRecalibracao(proposta) {
  if (!proposta?.envio) return proposta?.motivo || '';

  const {envio, retorno, reserva, lote} = proposta;
  const referencia = reserva ? ` Reserva prevista: ${identificarReserva(reserva)}.` : '';
  const alternativa = lote ? ` Lote alternativo em ${formatar(lote.envio)}, retorno em ${formatar(lote.retorno)}, ${lote.total} medidores.` : '';
  return `Envio sugerido em ${formatar(envio)}. Retorno previsto em ${formatar(retorno)}.${referencia}${alternativa} ${notaPrazo(reserva)}`;
}

function montarTooltipRecalibracao(e, proposta, periodo) {
  const dataHoje = hoje();
  const {atual} = situacaoEquipamento(e, dataHoje);
  const calibracao = periodo?.calibracao || atual?.data_calibracao;
  const vencimento = periodo?.vencimento || atual?.data_recalibracao;
  const dias = diasEntre(dataHoje, vencimento);
  const status = dias < 0 ? 'Vencida' : dias === 0 ? 'Vence hoje' : dia(calibracao) > dataHoje ? 'Agendada' : 'Em dia';
  const vigencia = calibracao && Number.isFinite(dias) ? `
    <section class="cal-tooltip-janela cal-tooltip-vigencia${dias < 0 ? ' is-vencida' : ''}">
      <h5><span>Período de calibração</span><span>${status}</span></h5>
      <dl><div><dt>Calibração</dt><dd>${esc(formatar(calibracao))}</dd></div>
        <div><dt>Vencimento</dt><dd>${esc(formatar(vencimento))}</dd></div></dl>
    </section>` : '';
  const janela = (rotulo, classe, dados) => {
    const margem = diasEntre(dados.retorno, atual?.data_recalibracao);
    const prazo = proposta.vencida ? 'Já vencida' : margem === 0 ? 'No vencimento' : Number.isFinite(margem) ? `${margem} d antes de vencer` : 'Sem validade';
    return `<section class="cal-tooltip-janela ${classe}"><h5>${rotulo}</h5><dl>
      <div><dt>Envio</dt><dd>${formatar(dados.envio)}</dd></div>
      <div><dt>Retorno previsto</dt><dd>${formatar(dados.retorno)}</dd></div>
      <div><dt>Margem</dt><dd>${prazo}</dd></div>
    </dl></section>`;
  };
  const codigo = [e.modelo, e.numero_serie ? `Série ${e.numero_serie}` : e.codigo].filter(Boolean).join(' · ');
  const cabecalho = `<header><strong>${esc(e.nome)}</strong>${codigo ? `<small>${esc(codigo)}</small>` : ''}</header>${vigencia}`;
  if (!proposta) return cabecalho;
  if (proposta.motivo) return `${cabecalho}<section class="cal-tooltip-janela cal-tooltip-alerta"><h5>${esc(proposta.rotuloMotivo || 'Sem janela segura')}</h5><p>${esc(proposta.motivo)}</p></section>`;

  const {reserva, lote, intervalo} = proposta;
  const referencia = reserva ? `<p class="cal-tooltip-reserva">Reserva prevista <strong>${esc(identificarReserva(reserva))}</strong></p>` : '';
  const outrosDoLote = lote?.medidores.filter(item => item.id !== e.id).map(item => esc([item.nome,item.modelo].filter(Boolean).join(' · '))).join(', ');
  const logistica = lote ? `${janela(`Envio em lote · ${lote.total} medidores`, 'cal-tooltip-lote', lote)}<p class="cal-tooltip-intervalo">No mesmo lote: ${outrosDoLote}</p>` : '';
  const distancia = intervalo ? `<p class="cal-tooltip-intervalo">Intervalo no grupo: <strong>${intervalo.dias} dias</strong> · meta de ${intervalo.meta} dias</p>` : '';
  return `${cabecalho}${janela('Envio sugerido', '', proposta)}${logistica}
    ${referencia}${distancia}<footer>${notaPrazo(reserva)}</footer>`;
}

function planejarRecalibracaoAvulsa(item, dataHoje) {
  if (temCalibracaoAgendada(item.e, dataHoje)) {
    return {rotuloMotivo:'Calibração agendada', motivo:'Confira as datas de envio e retorno com o laboratório.'};
  }

  const agora = numeroDia(dataHoje);
  const vencida = item.vence < agora;
  if (item.vence >= agora && item.vence < agora + DIAS_NO_LABORATORIO) {
    return {motivo:`O prazo estimado de ${DIAS_NO_LABORATORIO} dias ultrapassa o vencimento. Confirme um retorno mais rápido com o laboratório.`};
  }

  const envio = Number.isFinite(item.vence) && !vencida ? item.vence - DIAS_NO_LABORATORIO : agora;
  return {envio:dataDoDia(envio), retorno:dataDoDia(envio + DIAS_NO_LABORATORIO), vencida};
}

function planejarGrupoRecalibracao(grupo, dataHoje) {
  const agora = numeroDia(dataHoje);
  const idsValidos = new Map(grupo.filter(item => item.vence >= agora).map(item => [item.e.id, item.vence]));
  const prazo = item => Number.isFinite(item.vence) ? item.vence : Infinity;
  const ordem = [...grupo].sort((a, b) => prazo(a) - prazo(b) || String(a.e.id).localeCompare(String(b.e.id)));
  const validos = ordem.filter(item => idsValidos.has(item.e.id));
  const recuperar = ordem.filter(item => !idsValidos.has(item.e.id));
  const aviso = motivo => grupo.map(({e}) => [e.id, {motivo}]);
  if (!validos.length) return aviso('O grupo precisa de um medidor com validade ativa para servir de reserva.');
  if (grupo.some(({e}) => temCalibracaoAgendada(e, dataHoje))) {
    return aviso('O grupo já tem uma calibração agendada. Confira as datas de envio e retorno para definir a reserva.');
  }

  const limiteRecuperacao = Math.min(...validos.map((item, i) => item.vence - (i + 1) * DIAS_NO_LABORATORIO));
  if (limiteRecuperacao < agora || (validos.length === 1 && limiteRecuperacao < agora + DIAS_NO_LABORATORIO)) {
    return aviso('Os vencimentos exigem retorno mais rápido do laboratório ou uma reserva válida adicional.');
  }
  const recuperacoesIniciais = Math.min(recuperar.length, Math.floor((limiteRecuperacao - agora) / DIAS_NO_LABORATORIO));
  const inicioSeguro = agora + recuperacoesIniciais * DIAS_NO_LABORATORIO;
  // Distribui as janelas para manter a metade da validade entre envios, quando o prazo permite.
  const agenda = [];
  let limite = Infinity;
  for (let i = validos.length - 1; i >= 0; i--) {
    const item = validos[i];
    const limiteDoIntervalo = i + 1 < validos.length
      ? Math.max(inicioSeguro + i * DIAS_NO_LABORATORIO, limite - intervaloRecalibracao(item, validos[i + 1])) + DIAS_NO_LABORATORIO
      : Infinity;
    const retorno = Math.min(item.vence, limite, limiteDoIntervalo);
    const envio = retorno - DIAS_NO_LABORATORIO;
    agenda[i] = {item, envio, retorno};
    limite = envio;
  }
  const propostas = new Map();
  const limiteDaReserva = id => Math.min(...[...idsValidos].filter(([outro]) => outro !== id).map(([,validade]) => validade));
  const validadeAposRetorno = (item, retorno) => Number.isFinite(item.ciclo)
    ? retorno + item.ciclo : numeroDia(proximaCalibracao(dataDoDia(retorno)));

  function agendar(item, envio, retorno) {
    const reservas = [...idsValidos].filter(([id]) => id !== item.e.id);
    if (!reservas.length || reservas.some(([,validade]) => validade < retorno)) return false;
    const reserva = grupo.find(({e}) => e.id === reservas[0][0]).e;
    idsValidos.set(item.e.id, validadeAposRetorno(item, retorno));
    propostas.set(item.e.id, {envio:dataDoDia(envio), retorno:dataDoDia(retorno), reserva, vencida:item.vence < agora});
    return true;
  }

  let proximoEnvio = agora;
  function recuperarAte(limite, proximaJanela) {
    while (recuperar.length && proximoEnvio + DIAS_NO_LABORATORIO <= limite) {
      const item = recuperar[0];
      const retorno = proximoEnvio + DIAS_NO_LABORATORIO;
      if (proximaJanela) {
        const limiteRetorno = Math.min(proximaJanela.retorno, limiteDaReserva(proximaJanela.item.e.id), validadeAposRetorno(item, retorno));
        if (retorno + DIAS_NO_LABORATORIO > limiteRetorno) break;
      }
      if (!agendar(item, proximoEnvio, retorno)) break;
      recuperar.shift();
      proximoEnvio = retorno;
    }
  }
  for (const janela of agenda) {
    const {item} = janela;
    recuperarAte(janela.envio, janela);
    const retorno = Math.min(janela.retorno, limiteDaReserva(item.e.id));
    const envio = retorno - DIAS_NO_LABORATORIO;
    if (envio < proximoEnvio || !agendar(item, envio, retorno)) {
      return aviso('Confirme uma reserva válida durante todo o envio ou ajuste o prazo com o laboratório.');
    }
    proximoEnvio = retorno;
  }
  recuperarAte(Infinity);
  for (const {e} of recuperar) {
    propostas.set(e.id, {motivo:'Não há janela com reserva válida. Confirme o prazo com o laboratório.'});
  }
  return propostas;
}

function janelasParaLote(itens, propostas, chave, dataHoje) {
  const janelas = itens.filter(({e}) => propostas.get(e.id)?.envio).map(item => ({
    ...item, proposta: propostas.get(item.e.id)
  })).sort((a,b) => a.proposta.envio.localeCompare(b.proposta.envio));
  if (!janelas.length) return [];
  const fimDoGrupo = numeroDia(janelas.at(-1).proposta.retorno);

  return janelas.map((item, i) => {
    const anterior = janelas[i - 1];
    const ate = numeroDia(item.proposta.envio);
    let de = numeroDia(dataHoje);
    if (anterior) {
      const envioAnterior = numeroDia(anterior.proposta.envio);
      const dias = ate - envioAnterior;
      const meta = intervaloRecalibracao(anterior, item);
      item.proposta.intervalo = {dias, meta};
      de = envioAnterior + Math.min(dias, meta);
    }
    // Antecipar o envio só funciona se a validade após o retorno cobrir o restante do grupo.
    if (itens.length > 1) de = Math.max(de, fimDoGrupo - cicloRecalibracao(item) - DIAS_NO_LABORATORIO);
    if (!(item.vence >= numeroDia(dataHoje))) de = ate;
    return {chave, de, ate, e:item.e, proposta:item.proposta};
  });
}

function sugerirEnviosEmLote(janelas) {
  const datas = new Set(janelas.map(janela => janela.ate));
  const lotes = [...datas].map(data => {
    const participantes = janelas.filter(janela => janela.de <= data && data <= janela.ate);
    const antecipacao = participantes.reduce((total, janela) => total + janela.ate - data, 0);
    return {data, participantes, antecipacao};
  }).sort((a, b) => b.participantes.length - a.participantes.length || a.antecipacao - b.antecipacao || a.data - b.data);

  for (const {data, participantes} of lotes) {
    const porGrupo = new Map(participantes.filter(({proposta}) => !proposta.lote).map(janela => [janela.chave, janela]));
    if (porGrupo.size < 2) continue;
    const elegiveis = [...porGrupo.values()];
    const medidores = elegiveis.map(({e}) => ({id:e.id,nome:e.nome,modelo:e.modelo}));
    const alternativa = {envio:dataDoDia(data), retorno:dataDoDia(data + DIAS_NO_LABORATORIO), total:elegiveis.length, medidores};
    for (const {proposta} of elegiveis) proposta.lote = alternativa;
  }
}

export function sugerirRecalibracoes(equipamentos, dataHoje = hoje()) {
  const grupos = new Map();
  for (const e of equipamentos) {
    const chave = nomeCalendarioCalibracoes(e.nome);
    if (!Number(e.ativo) || !chave) continue;
    if (!grupos.has(chave)) grupos.set(chave, []);
    grupos.get(chave).push(e);
  }

  const sugestoes = new Map();
  const janelas = [];
  for (const [chave, grupo] of grupos) {
    const itens = grupo.map(e => {
      const {atual} = situacaoEquipamento(e, dataHoje);
      const vence = numeroDia(atual?.data_recalibracao);
      const ciclo = diasEntre(atual?.data_calibracao, atual?.data_recalibracao);
      return {e, vence, ciclo: ciclo >= 0 ? ciclo : NaN};
    });
    const propostas = itens.length === 1
      ? new Map([[itens[0].e.id, planejarRecalibracaoAvulsa(itens[0], dataHoje)]])
      : new Map(planejarGrupoRecalibracao(itens, dataHoje));
    for (const [id, proposta] of propostas) sugestoes.set(id, proposta);
    janelas.push(...janelasParaLote(itens, propostas, chave, dataHoje));
  }
  sugerirEnviosEmLote(janelas);
  return sugestoes;
}

export function dadosCronogramaCalibracoes(equipamentos,ano,quantidadeAnos=1,mesInicial=0,quantidade=12*quantidadeAnos,historico=quantidade!==12*quantidadeAnos) {
  const meses=quantidade, primeiro=ano*12+mesInicial;
  if(!Number.isInteger(ano) || ano<1900 || ano>2201)throw new RangeError('Ano inválido.');
  return equipamentos.map(e=>{
    const registros=[...(e.historico || [])].filter(c=>/^\d{4}-\d{2}-\d{2}/.test(String(c.data_calibracao || ''))).sort((a,b)=>dia(b.data_calibracao).localeCompare(dia(a.data_calibracao)) || String(b.criado_em || '').localeCompare(String(a.criado_em || '')) || String(b.id || '').localeCompare(String(a.id || '')));
    const ultimo=registros.find(c=>indiceMes(dia(c.data_calibracao))<primeiro+meses) || registros.at(-1);
    function criarPeriodo(ultimo){
      const calibracao=ultimo?dia(ultimo.data_calibracao):null,vencimento=calibracao?vencimentoCertificado(ultimo):null;
      const inicio=calibracao?indiceMes(calibracao)-primeiro+.5:0;
      const fim=vencimento?indiceMes(vencimento)-primeiro+.5:0;
      const de=Math.max(0,Math.min(meses,inicio)),ate=Math.max(0,Math.min(meses,fim));
      return {equipamento:e,calibracao,vencimento,esquerda:de/meses*100,largura:Math.max(0,ate-de)/meses*100,marcaInicio:!!calibracao&&inicio>=0&&inicio<meses,marcaFim:!!vencimento&&fim>=0&&fim<meses,continuaAntes:!!calibracao&&inicio<0&&fim>0,continuaDepois:!!calibracao&&fim>meses&&inicio<meses,fora:!calibracao || fim<=0 || inicio>=meses};
    }
    const principal=criarPeriodo(ultimo);
    if(historico)principal.periodos=registros.slice().reverse().map(criarPeriodo).filter(p=>!p.fora);
    return principal;
  }).sort((a,b)=>{
    const grupo=e=>[e.fabricante,e.modelo || e.nome].filter(Boolean).join(' ');
    const nomeA=nomeCalendarioCalibracoes(a.equipamento.nome),nomeB=nomeCalendarioCalibracoes(b.equipamento.nome);
    return nomeA.localeCompare(nomeB,'pt-BR',{numeric:true}) || nomeA.localeCompare(nomeB,'pt-BR') || grupo(a.equipamento).localeCompare(grupo(b.equipamento),'pt-BR',{sensitivity:'base',numeric:true}) || String(a.equipamento.numero_serie || '').localeCompare(String(b.equipamento.numero_serie || ''),'pt-BR',{numeric:true});
  });
}
export function initCalibracoes() {
  const root = document.getElementById('calibracoes'); if (!root || root.dataset.initialized) return; root.dataset.initialized='true';
  const $ = id => root.querySelector('#'+id);
  let equipamentos=[],selecionado=null,carregado=false,carregando=false,compartilhado=null,ultimoFoco=null;
  let carregamentoConcluido=false;
  const mesAtual=indiceMes(hoje());
  let mesCentral=mesAtual,anoCronograma=Math.floor(mesAtual/12),listaCronograma=[],sugestoesCalendario=new Map();
  const tooltipCalendario = $('cal-timeline-tooltip');
  let linhaTooltip = null, barraTooltip = null, ultimoPonteiroFoiToque = false;
  $('cal-timeline-envios').title=NOTA_SUGESTAO_RECALIBRACAO;
  let contexto={}; try { contexto=JSON.parse(sessionStorage.getItem('saas_contexto') || '{}'); } catch {}
  const permitido = podeAcaoCalibracoes('visualizar');
  root.querySelector('[data-cal-action="importar"]').hidden=!!contexto.modo_saas;
  function aplicarAcoes(container) {
    container.querySelectorAll('[data-cal-action]').forEach(botao => {
      const acao = PERMISSAO_POR_ACAO[botao.dataset.calAction];
      if (acao) botao.dataset.calibracoesAcao = acao;
    });
    aplicarPermissoes(container);
  }
  function configurarSalvamento(form, acao) {
    const botao = form.querySelector('[type="submit"]');
    botao.dataset.calibracoesAcao = acao;
    aplicarPermissoes(botao);
  }
  $('cal-public-link').dataset.calibracoesAcao = 'editar';
  aplicarAcoes(root);
  function mensagem(texto='',error=false){$('cal-mensagem').textContent=texto;$('cal-mensagem').classList.toggle('error',error);}
  async function api(path='',options={}) {
    const r = await (window.apiFetch || fetch)(API+path,{credentials:'include',...options,headers:{...(options.body instanceof FormData?{}:{'Content-Type':'application/json'}),...options.headers}});
    const d = await r.json().catch(()=>({}));
    if (r.status === 403) await recarregarPermissoesDinamicas();
    if (!r.ok) throw new Error(d.erro || d.mensagem || 'Não foi possível concluir a operação.');
    return d;
  }
  async function carregar(){
    if(carregando || !podeAcaoCalibracoes('visualizar'))return;carregando=true;root.setAttribute('aria-busy','true');mensagem('Carregando equipamentos…');
    try{equipamentos=(await api()).map(e=>({...e,historico:(e.historico || []).map(c=>({...c,data_recalibracao:vencimentoCertificado(c)}))}));carregado=true;if(selecionado&&!equipamentos.some(e=>e.id===selecionado))selecionado=null;render();mensagem();}
    catch(e){mensagem(e.message,true);if(!carregado)$('cal-cards').innerHTML='<div class="cal-empty">Não foi possível carregar. Use Atualizar para tentar novamente.</div>';}
    finally{carregando=false;carregamentoConcluido=true;root.removeAttribute('aria-busy');root.dispatchEvent(new CustomEvent('calibracoes:pronto'));}
  }
  function render(){
    for(const [id,valores] of [
      ['cal-fabricantes',equipamentos.map(e=>e.fabricante)],
      ['cal-laboratorios',equipamentos.flatMap(e=>e.historico.map(c=>c.laboratorio))]
    ]){
      const nomes=new Map();
      for(const valor of valores){
        const nome=String(valor || '').trim();
        if(nome)nomes.set(nome.toLocaleLowerCase('pt-BR'),nome);
      }
      $(id).innerHTML=[...nomes.values()].sort((a,b)=>a.localeCompare(b,'pt-BR')).map(nome=>'<option value="'+esc(nome)+'"></option>').join('');
    }
    const filtro=$('cal-filtro').value,busca=$('cal-busca').value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase(),ativos=equipamentos.filter(e=>Number(e.ativo));
    const resumo=[['todos','Equipamentos',ativos.length],['vencida','Vencidas',ativos.filter(e=>situacaoEquipamento(e).status==='vencida').length],['proxima','Próximas',ativos.filter(e=>situacaoEquipamento(e).status==='proxima').length],['pendente','Sem validade',ativos.filter(e=>situacaoEquipamento(e).status==='pendente').length]];
    $('cal-resumo').innerHTML=resumo.map(([status,label,n])=>'<button type="button" class="cal-stat" data-status="'+status+'" data-cal-action="filtrar" aria-pressed="'+(filtro===status)+'"><strong>'+n+'</strong><span>'+label+'</span></button>').join('');
    const lista=equipamentos.filter(e=>{const s=situacaoEquipamento(e).status,texto=[e.nome,e.modelo,e.numero_serie,e.fabricante,e.codigo].join(' ').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();return (filtro==='arquivados'?s==='arquivado':s!=='arquivado'&&(filtro==='todos'||s===filtro))&&texto.includes(busca);}).sort((a,b)=>a.nome.localeCompare(b.nome,'pt-BR'));
    $('cal-contagem').textContent=lista.length+' equipamento(s)';
    $('cal-cards').innerHTML=lista.length?lista.map(e=>renderCartaoEquipamento(e,situacaoEquipamento(e),selecionado)).join(''):'<div class="cal-empty">'+(equipamentos.length?'Nenhum equipamento corresponde aos filtros.':'Cadastre um equipamento ou importe os 21 registros da planilha de referência.')+'</div>';
    listaCronograma=lista;
    sugestoesCalendario=sugerirRecalibracoes(equipamentos);
    $('cal-timeline-envios').hidden=!lista.some(e=>sugestoesCalendario.has(e.id));
    $('cal-timeline-lotes').hidden=!lista.some(e=>sugestoesCalendario.get(e.id)?.lote);
    renderCronograma();renderInspector();
  }
  function renderCronograma(){
    ocultarTooltipCalendario();
    const primeiro=mesCentral-MESES_ANTERIORES;
    $('cal-timeline-chart').innerHTML=montarCalendario(Math.floor(primeiro/12),1,primeiro%12,MESES_VISIVEIS);
  }
  function ocultarTooltipCalendario(){
    tooltipCalendario.hidden = true;
    linhaTooltip = null;
    barraTooltip = null;
  }
  function mostrarTooltipCalendario(linha, x, barra = null){
    const equipamento = equipamentos.find(e => e.id === linha.dataset.id);
    const proposta = sugestoesCalendario.get(linha.dataset.id);
    if (!equipamento) return;

    linhaTooltip = linha;
    barraTooltip = barra;
    tooltipCalendario.innerHTML = montarTooltipRecalibracao(equipamento, proposta, (barra || linha).dataset);
    tooltipCalendario.hidden = false;
    const {top, bottom, left} = linha.getBoundingClientRect();
    const {offsetWidth:largura, offsetHeight:altura} = tooltipCalendario;
    const espaco = 8;
    const preferenciaY = bottom + altura + 2 * espaco <= window.innerHeight ? bottom + espaco : top - altura - espaco;
    tooltipCalendario.style.left = `${Math.max(espaco, Math.min((x ?? left) + espaco, window.innerWidth - largura - espaco))}px`;
    tooltipCalendario.style.top = `${Math.max(espaco, Math.min(preferenciaY, window.innerHeight - altura - espaco))}px`;
  }
  function atualizarTooltipPeloPonteiro(event){
    const linha = event.target.closest('.cal-timeline-row[data-cal-tooltip]');
    const barra = event.target.closest('.cal-timeline-period');
    if (linha && (linha !== linhaTooltip || barra !== barraTooltip)) mostrarTooltipCalendario(linha, event.clientX, barra);
  }
  root.addEventListener('pointerover', event => {
    if (!ultimoPonteiroFoiToque && event.pointerType !== 'touch') atualizarTooltipPeloPonteiro(event);
  });
  root.addEventListener('pointermove', event => {
    if (!ultimoPonteiroFoiToque || event.pointerType === 'touch') return;
    ultimoPonteiroFoiToque = false;
    ocultarTooltipCalendario();
    atualizarTooltipPeloPonteiro(event);
  });
  root.addEventListener('pointerout', event => {
    if (!ultimoPonteiroFoiToque && linhaTooltip?.contains(event.target) && !linhaTooltip.contains(event.relatedTarget) && !linhaTooltip.matches(':focus-visible')) ocultarTooltipCalendario();
  });
  root.addEventListener('focusin', event => {
    const linha = event.target.closest('.cal-timeline-row[data-cal-tooltip]');
    if (linha?.matches(':focus-visible')) mostrarTooltipCalendario(linha);
  });
  root.addEventListener('focusout', event => {
    if (linhaTooltip === event.target && !linhaTooltip.matches(':hover')) ocultarTooltipCalendario();
  });
  root.addEventListener('pointerdown', event => {
    ultimoPonteiroFoiToque = event.pointerType === 'touch';
    if (linhaTooltip && !linhaTooltip.contains(event.target)) ocultarTooltipCalendario();
  });
  function montarCalendario(ano,quantidadeAnos=1,mesInicial=0,quantidade=12*quantidadeAnos){
    const interativo=arguments.length>2, primeiro=ano*12+mesInicial;
    const meses=Array.from({length:quantidade},(_,i)=>({nome:MESES_CALIBRACAO[(primeiro+i)%12],ano:Math.floor((primeiro+i)/12)}));
    const linhas=dadosCronogramaCalibracoes(listaCronograma,ano,quantidadeAnos,mesInicial,quantidade,interativo),contagens=Array(meses.length).fill(0),mesAno=data=>MESES_CALIBRACAO[Number(data.slice(5,7))-1].toLowerCase()+'/'+data.slice(0,4);
    const axis='<div class="cal-timeline-axis"><span>Equipamento / modelo</span><div class="cal-timeline-months">'+meses.map((m,i)=>'<span'+(interativo&&primeiro+i===mesAtual?' aria-current="date"':'')+'>'+m.nome+(interativo?' / '+m.ano:'')+'</span>').join('')+'</div></div>';
    const rows=linhas.map((l,indice)=>{
      const e=l.equipamento;
      const descricao=l.calibracao?'Calibração: '+formatar(l.calibracao)+' · Vencimento: '+formatar(l.vencimento):'Sem certificado de calibração';
      const chave=nomeCalendarioCalibracoes(e.nome);
      const anterior=nomeCalendarioCalibracoes(linhas[indice-1]?.equipamento.nome);
      const seguinte=nomeCalendarioCalibracoes(linhas[indice+1]?.equipamento.nome);
      const repetido=chave&&(chave===anterior||chave===seguinte);
      function desenharPeriodo(l){
        const dias=l.vencimento?diasEntre(hoje(),l.vencimento):null;
        const status=dias===null?'':dias<0?'vencida':dias<=DIAS_ALERTA_VALIDADE?'proxima':'regular';
        if(l.marcaFim)contagens[indiceMes(l.vencimento)-primeiro]++;
        return l.fora?'<span class="cal-timeline-no-period">'+(l.calibracao?'Sem registro no período':'Sem certificado')+'</span>':`<span class="cal-timeline-period ${status}" data-calibracao="${esc(l.calibracao)}" data-vencimento="${esc(l.vencimento)}" style="left:${l.esquerda}%;width:${l.largura}%">${l.marcaInicio?'<i class="cal-period-start"></i>':''}${l.marcaFim?`<i class="cal-period-end ${status}"></i>`:''}${l.continuaAntes?'<i class="cal-period-before"></i>':''}${l.continuaDepois?'<i class="cal-period-after"></i>':''}</span>`;
      }
      const periodo=(l.periodos?.length?l.periodos:[l]).map(desenharPeriodo).join('');
      const proposta = sugestoesCalendario.get(e.id);
      let rotulo = '', marcas = '';
      if (proposta?.envio) {
        const {envio, vencida, lote} = proposta;
        const prefixo = vencida ? 'Vencida · Sug.' : 'Sug.';
        const rotuloLote = lote ? `<span class="cal-timeline-sugestao cal-timeline-lote">Lote ${mesAno(lote.envio)}</span>` : '';
        rotulo = `<span class="cal-timeline-envio-labels"><span class="cal-timeline-sugestao">${prefixo} ${mesAno(envio)}</span>${rotuloLote}</span>`;
        const desenharBarra = (data, emLote = false) => {
          const deslocamento = indiceMes(data) - primeiro;
          if (deslocamento < 0 || deslocamento >= meses.length) return '';
          return `<i class="cal-timeline-marca-envio${emLote ? ' cal-timeline-marca-lote' : ''}" style="left:${(deslocamento + .5) / meses.length * 100}%;width:${50 / meses.length}%"></i>`;
        };
        marcas = desenharBarra(envio) + (lote ? desenharBarra(lote.envio, true) : '');
      } else if (proposta?.motivo) {
        rotulo = `<span class="cal-timeline-sugestao cal-timeline-conflito">${esc(proposta.rotuloMotivo || 'Sem janela segura')}</span>`;
      }
      const detalhes = descreverSugestaoRecalibracao(proposta);
      const descricaoCompleta = detalhes ? `${descricao} · ${detalhes}` : descricao;
      const identificacao = [e.modelo ? `<span class="cal-model">${esc(e.modelo)}</span>` : '', esc(e.numero_serie ? `Série ${e.numero_serie}` : 'Sem série')].filter(Boolean).join(' · ');
      return `${repetido && chave!==anterior ? `<div class="cal-timeline-group" role="group" aria-label="${esc(e.nome)}">` : ''}
        <button type="button" class="cal-timeline-row" data-cal-action="selecionar" data-id="${esc(e.id)}" aria-pressed="${selecionado===e.id}"
          ${interativo && (proposta || l.calibracao) ? `data-cal-tooltip data-calibracao="${esc(l.calibracao)}" data-vencimento="${esc(l.vencimento)}"` : `title="${esc(descricaoCompleta)}"`}
          aria-label="${esc(`${e.nome} · ${e.numero_serie || 'série não informada'} · ${descricaoCompleta}`)}">
          <span class="cal-timeline-name"><strong>${esc(e.nome)}</strong><small>${identificacao}</small>${rotulo}</span>
          <span class="cal-timeline-track" aria-hidden="true">${periodo}${marcas}</span>
        </button>${repetido && chave!==seguinte ? '</div>' : ''}`;
    }).join('');
    const total='<div class="cal-timeline-totals"><span>Vencimentos'+(interativo?'':' em '+ano)+'</span><div class="cal-timeline-months">'+contagens.map((n,m)=>'<span class="'+(n>1?'cal-due-cluster':'')+'" title="'+n+' vencimento(s) em '+meses[m].nome+'/'+meses[m].ano+'">'+(n || '–')+'</span>').join('')+'</div></div>';
    const anos=quantidadeAnos>1?'<div class="cal-timeline-axis cal-timeline-years"><span></span><div style="display:grid;grid-template-columns:repeat('+quantidadeAnos+',1fr);text-align:center">'+Array.from({length:quantidadeAnos},(_,i)=>'<strong>'+ (ano+i)+'</strong>').join('')+'</div></div>':'';
    return anos+axis+(rows || '<p class="cal-timeline-empty">Nenhum equipamento nos filtros atuais.</p>')+total;
  }
  function imprimirCalendario(){
    const janela=window.open('','_blank');
    if(!janela){mensagem('Permita abrir a janela de impressão para exportar o calendário.',true);return;}
    const estilos=[...document.querySelectorAll('link[rel="stylesheet"],style')].map(e=>e.outerHTML).join('');
    const filtro=$('cal-filtro').selectedOptions[0]?.textContent || '';
    const busca=$('cal-busca').value;
    const notaLote = $('cal-timeline-lotes').hidden ? '' : ' Amarelo: alternativa de envio em lote.';
    const notaEnvio = $('cal-timeline-envios').hidden ? '' : ` · Verde: envio sugerido.${notaLote} ${NOTA_SUGESTAO_RECALIBRACAO}`;
    const paginas='<section class="cal-print-page"><h1>Calendário de calibrações · '+anoCronograma+'–'+(anoCronograma+1)+'</h1><p>'+esc(filtro)+(busca?' · Busca: '+esc(busca):'')+' · Laranja: vence em até 30 dias · Vermelho: vencido'+esc(notaEnvio)+'</p><div class="cal-timeline-chart cal-timeline-two-years">'+montarCalendario(anoCronograma,2)+'</div></section>';
    janela.document.open();
    janela.document.write('<!doctype html><html lang="pt-BR" data-theme="light"><head><meta charset="utf-8"><title>Calendário de calibrações — '+anoCronograma+' e '+(anoCronograma+1)+'</title>'+estilos+'<style>@page{size:A4 landscape;margin:12mm}html,body{margin:0;background:white!important;color:#222;font:11px Arial}body{padding:12px}#calibracoes{display:block!important;height:auto!important;overflow:visible!important;--cal-bg:#fff;--cal-ink:#222;--cal-muted:#555;--cal-line:#ddd}#calibracoes .cal-timeline-chart{min-width:0}#calibracoes .cal-timeline-two-years .cal-timeline-months{grid-template-columns:repeat(24,minmax(0,1fr));font-size:8px}#calibracoes .cal-timeline-two-years .cal-timeline-track{background-size:calc(100% / 24) 100%}#calibracoes .cal-timeline-two-years .cal-timeline-months>span:nth-child(13){border-left:1px solid #888}#calibracoes .cal-timeline-two-years .cal-timeline-track:after{content:"";position:absolute;left:50%;top:0;bottom:0;border-left:1px solid #888;pointer-events:none}#calibracoes .cal-timeline-row{min-height:25px!important;padding:1px 0!important;break-inside:avoid}#calibracoes .cal-timeline-name small{display:block!important}#calibracoes .cal-timeline-axis,#calibracoes .cal-timeline-totals{position:static}#calibracoes .cal-timeline-group{break-inside:avoid}*{print-color-adjust:exact;-webkit-print-color-adjust:exact}h1{font-size:17px;margin:0 0 5px}p{margin:0 0 12px}.print-controls{margin-bottom:12px}.cal-print-page+.cal-print-page{margin-top:18px}@media print{body{padding:0}.print-controls{display:none}.cal-print-page+.cal-print-page{margin-top:14px}}</style></head><body><button class="print-controls">Imprimir / Salvar como PDF</button><div id="calibracoes">'+paginas+'</div></body></html>');
    janela.document.querySelector('.print-controls')?.addEventListener('click',()=>janela.print());
    janela.document.close();
    janela.addEventListener('load',()=>{janela.focus();janela.print();},{once:true});
  }
  function renderCertificado(c){
    const documento=Number(c.tem_documento),arquivo=c.arquivo_nome || (documento?'Documento na nuvem':'Registro sem PDF anexado');
    const detalhes=[c.numero?'Cert. '+c.numero:'',c.laboratorio].filter(Boolean).join(' · ');
    return '<article class="cal-cert" data-cert="'+esc(c.id)+'">'+
      '<div class="cal-cert-heading"><strong>'+formatar(c.data_calibracao)+(dia(c.data_calibracao)>hoje()?' · Agendada':'')+'</strong><small>Vence '+formatar(c.data_recalibracao)+'</small></div>'+
      (detalhes?'<p class="cal-cert-meta">'+esc(detalhes)+'</p>':'')+
      (c.observacoes?'<p class="cal-cert-note">'+esc(c.observacoes)+'</p>':'')+
      '<p class="cal-cert-file" title="'+esc(arquivo)+'">'+esc(arquivo)+'</p><div class="cal-actions">'+
      (documento?'<a class="cal-btn" href="'+API+'/certificados/'+encodeURIComponent(c.id)+'/abrir" target="_blank" rel="noopener noreferrer">Abrir PDF</a><button class="cal-btn" type="button" data-cal-action="compartilhar" title="Compartilhar link / QR Code">Link / QR</button>':'')+
      (Number(c.compartilhado)?'<button class="cal-btn" type="button" data-cal-action="revogar">Revogar</button>':'')+
      '<button class="cal-btn" type="button" data-cal-action="editar-cert" title="Editar certificado">Editar</button>'+
      '<button class="cal-btn cal-danger cal-cert-delete" type="button" data-cal-action="remover-cert" aria-label="Excluir certificado" title="Excluir certificado"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7"/></svg></button></div></article>';
  }
  function renderInspector(){
    const e=equipamentos.find(e=>e.id===selecionado);if(!e){$('cal-inspector').innerHTML='<div class="cal-empty">Selecione um equipamento para consultar os certificados e o histórico.</div>';return;}
    const status=situacaoEquipamento(e);
    const proposta=sugestoesCalendario.get(e.id),detalhesEnvio=descreverSugestaoRecalibracao(proposta);
    $('cal-inspector').innerHTML='<span class="cal-badge '+status.status+'">'+LABELS[status.status]+'</span><h4>'+esc(e.nome)+'</h4><small class=cal-model>'+esc(e.modelo)+'</small><dl><dt>Fabricante</dt><dd>'+esc(e.fabricante||'Não informado')+'</dd><dt>Nº de série</dt><dd>'+esc(e.numero_serie||'Não informado')+'</dd><dt>Código</dt><dd>'+esc(e.codigo||'Não informado')+'</dd><dt>Calibração</dt><dd>'+formatar(status.atual?.data_calibracao)+'</dd><dt>Recalibrar</dt><dd>'+formatar(status.atual?.data_recalibracao)+'</dd></dl>'+(e.observacoes?'<p class="cal-note">'+esc(e.observacoes)+'</p>':'')+'<div class="cal-actions"><button class="cal-btn" type="button" data-cal-action="editar" title="Editar equipamento">Editar</button><button class="cal-btn cal-danger" type="button" data-cal-action="remover-equipamento" title="Excluir equipamento">Excluir</button></div><div class="cal-history-title"><h4>Histórico ('+e.historico.length+')</h4><button class="cal-btn cal-primary" type="button" data-cal-action="certificado">+ Certificado</button></div>'+e.historico.map(renderCertificado).join('')+(!e.historico.length?'<p class="cal-empty">Nenhum certificado adicionado.</p>':'');
    if(detalhesEnvio){
      const nota=document.createElement('aside');
      nota.className=`cal-envio-detalhes${proposta.motivo?' is-conflito':''}`;
      nota.textContent=detalhesEnvio;
      $('cal-inspector').querySelector('dl').after(nota);
    }
    aplicarAcoes($('cal-inspector'));
  }
  function abrirDialog(id){ultimoFoco=document.activeElement;const d=$(id);d.querySelector('.cal-form-error')?.replaceChildren();d.showModal();}
  function fecharDialog(d){if(d.dataset.busy)return;d.close();ultimoFoco?.focus();}
  function equipamentoForm(e){const f=$('cal-equip-form');f.reset();for(const n of ['id','nome','modelo','fabricante','numero_serie','codigo','tipo','observacoes'])f.elements[n].value=e?.[n] || '';f.elements.ativo.checked=e?!!Number(e.ativo):true;$('cal-ativo-wrap').hidden=!e;$('cal-equip-title').textContent=e?'Editar equipamento':'Novo equipamento';configurarSalvamento(f,e?'editar':'adicionar');abrirDialog('cal-equip-dialog');}
  async function salvarForm(f,dialog,fn){const b=f.querySelector('[type="submit"]'),error=f.querySelector('.cal-form-error');b.disabled=true;dialog.dataset.busy='true';error.textContent='Salvando…';try{await fn();delete dialog.dataset.busy;fecharDialog(dialog);await carregar();}catch(e){error.textContent=e.message;}finally{delete dialog.dataset.busy;b.disabled=false;}}
  async function confirmar(t){if(window.Swal){const r=await window.Swal.fire({title:'Confirmar ação',text:t,customClass:{popup:'cal-confirm-dialog'},icon:'question',showCancelButton:true,confirmButtonText:'Confirmar',cancelButtonText:'Cancelar'});return r.isConfirmed;}return window.confirm(t);}
  async function compartilhar(id){const r=await api('/certificados/'+id+'/compartilhar',{method:'POST'}),url=new URL(r.caminho,location.origin).href;compartilhado=id;$('cal-public-notice').hidden=!r.publico;$('cal-share-dialog').querySelector('[data-cal-action="revogar-atual"]').hidden=!!r.publico;$('cal-public-link').href=url;$('cal-public-link').textContent=url;$('cal-local-link').hidden=!!r.publico || !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);const img=$('cal-qr');img.hidden=false;$('cal-qr-status').textContent='Gerando QR Code…';img.onload=()=>{$('cal-qr-status').textContent='';};img.onerror=()=>{img.hidden=true;$('cal-qr-status').textContent='Não foi possível gerar o QR Code. O link continua disponível.';};img.src='https://api.qrserver.com/v1/create-qr-code/?size=320x320&data='+encodeURIComponent(url);abrirDialog('cal-share-dialog');const c=equipamentos.find(e=>e.id===selecionado)?.historico.find(c=>c.id===id);if(c)c.compartilhado=r.publico?0:1;renderInspector();}
  root.addEventListener('click',async event=>{
    const close=event.target.closest('[data-cal-close]');if(close){fecharDialog(close.closest('dialog'));return;}
    const b=event.target.closest('[data-cal-action]');if(!b)return;const action=b.dataset.calAction,id=b.closest('[data-cert]')?.dataset.cert,e=equipamentos.find(e=>e.id===selecionado);
    const acao = PERMISSAO_POR_ACAO[action];
    if (acao && !podeAcaoCalibracoes(acao)) return;
    if(action==='imprimir-calendario'){imprimirCalendario();return;}
    if(action==='expandir-calendario'){
      ocultarTooltipCalendario();
      const expandido=root.querySelector('.cal-timeline').classList.toggle('cal-timeline-expanded');
      const filtros=root.querySelector('.cal-filters');
      const calendario=root.querySelector('.cal-timeline');
      if(expandido){
        calendario.insertBefore(filtros,$('cal-timeline-scroll'));
      }else{
        root.insertBefore(filtros,$('cal-mensagem'));
      }
      b.setAttribute('aria-expanded',String(expandido));
      b.textContent=expandido?'↙ Recolher':'⛶ Expandir';
      b.title=expandido?'Recolher calendário':'Expandir calendário';
      return;
    }
    if(action==='selecionar'){
      const peloCard=b.classList.contains('cal-equipment');
      const barra=event.target.closest('.cal-timeline-period');
      selecionado=b.dataset.id;render();
      const linha=[...root.querySelectorAll('.cal-timeline-row')].find(item=>item.dataset.id===selecionado);
      if(peloCard){
        const area=root.querySelector('.cal-timeline-scroll');
        if(area?.getClientRects().length&&linha){
          const caixa=area.getBoundingClientRect(),alvo=linha.getBoundingClientRect();
          const topo=root.querySelector('.cal-timeline-axis')?.getBoundingClientRect().height || 0;
          const rodape=root.querySelector('.cal-timeline-totals')?.getBoundingClientRect().height || 0;
          if(alvo.top<caixa.top+topo || alvo.bottom>caixa.bottom-rodape){
            area.scrollTop+=alvo.top-caixa.top-topo-(area.clientHeight-topo-rodape-alvo.height)/2;
          }
        }
      } else if (linha?.hasAttribute('data-cal-tooltip') && event.pointerType === 'touch') mostrarTooltipCalendario(linha, event.clientX, barra);
      return;
    }
    if(action==='filtrar'){$('cal-filtro').value=b.dataset.status;render();return;}
    if(action==='novo'){equipamentoForm();return;}if(action==='editar'){equipamentoForm(e);return;}
    if(action==='certificado'||action==='editar-cert'){
      const c=action==='editar-cert'?e?.historico.find(c=>c.id===id):null;
      if(action==='editar-cert'&&!c)return;
      const f=$('cal-cert-form');f.reset();f.dataset.certificado=c?.id || '';
      f.elements.equipamento_id.value=e.id;
      for(const nome of ['data_calibracao','data_recalibracao','numero','laboratorio','observacoes'])f.elements[nome].value=c?(nome.startsWith('data_')?dia(c[nome]):c[nome] || ''):'';
      if(!c){f.elements.data_calibracao.value=hoje();atualizarVencimentoAutomatico();}
      f.elements.arquivo.closest('label').hidden=Boolean(c);
      f.elements.link_externo.closest('label').hidden=Boolean(c);
      $('cal-cert-title').textContent=c?'Editar certificado':'Adicionar certificado';
      f.querySelector('[type="submit"]').textContent=c?'Salvar alterações':'Adicionar ao histórico';
      configurarSalvamento(f,c?'editar':'adicionar');
      abrirDialog('cal-cert-dialog');return;
    }
    b.disabled=true;
    try{
      if(action==='remover-equipamento' && e){
        if(await confirmar('Excluir permanentemente o equipamento "'+e.nome+'"? Todos os certificados do histórico e os PDFs anexados no Supabase serão apagados primeiro, e depois o equipamento. Links e QR Codes desses PDFs deixarão de funcionar. Documentos de links externos continuam no provedor de origem.')){
          try{
            await api('/'+encodeURIComponent(e.id),{method:'DELETE'});
            selecionado=null;mensagem('Equipamento e certificados excluídos.');
          }finally{await carregar();}
        }
      }
      if(action==='atualizar'){
        await recarregarPermissoesDinamicas();
        if (podeAcaoCalibracoes('visualizar')) await carregar();
        else {
          equipamentos=[];selecionado=null;carregado=false;render();
          mensagem('Você não tem permissão para consultar Calibrações.',true);
        }
      }
      if(action==='importar' && await confirmar('Importar os 21 equipamentos da planilha? Registros já importados serão preservados.')){const r=await api('/referencia',{method:'POST'});await carregar();mensagem(r.criados+' equipamento(s) importado(s). Os PDFs podem ser anexados no histórico.');}
      if(action==='compartilhar')await compartilhar(id);
      if(action==='revogar'||action==='revogar-atual'){if(await confirmar('Revogar o acesso por link e QR Code deste certificado?')){await api('/certificados/'+(id||compartilhado)+'/compartilhar',{method:'DELETE'});if(action==='revogar-atual')fecharDialog($('cal-share-dialog'));await carregar();mensagem('Link revogado.');}}
      if(action==='remover-cert'){const c=e?.historico.find(c=>c.id===id),texto=c?.arquivo_nome?'Excluir permanentemente o certificado e o PDF do Supabase? O link do cliente deixará de funcionar.':'Excluir este registro do histórico? Se houver um documento hospedado por link externo, ele continuará no provedor de origem.';if(await confirmar(texto)){await api('/certificados/'+id,{method:'DELETE'});await carregar();mensagem('Certificado excluído.');}}
      if(action==='copiar'){await navigator.clipboard.writeText($('cal-public-link').href);b.textContent='Link copiado';setTimeout(()=>b.textContent='Copiar link',1800);}
      if(action==='baixar-qr')window.open($('cal-qr').src,'_blank','noopener,noreferrer');
    }catch(e){mensagem(e.message,true);if($('cal-share-dialog').open)$('cal-qr-status').textContent=e.message;}finally{b.disabled=false;}
  });
  root.addEventListener('keydown',event=>{
    if (event.key === 'Escape' && linhaTooltip) {
      ocultarTooltipCalendario();
      event.preventDefault();
      return;
    }
    if(event.key==='Escape' && !root.querySelector('dialog[open]') && root.querySelector('.cal-timeline-expanded')){
      $('cal-timeline-expand').click();
      $('cal-timeline-expand').focus({preventScroll:true});
    }
  });
  const areaCronograma=$("cal-timeline-scroll");
  areaCronograma.addEventListener('scroll', ocultarTooltipCalendario, {passive:true});
  function navegarMeses(mes){
    mesCentral=Math.max(1900*12+MESES_ANTERIORES,Math.min(2202*12-1-MESES_SEGUINTES,mes));
    anoCronograma=Math.floor(mesCentral/12);
    renderCronograma();
  }
  $("cal-timeline-prev").addEventListener("click",()=>navegarMeses(mesCentral-1));
  $("cal-timeline-next").addEventListener("click",()=>navegarMeses(mesCentral+1));
  $("cal-timeline-today").addEventListener("click",()=>navegarMeses(mesAtual));
  let arrasteMes=null, arrastouMes=false;
  areaCronograma.addEventListener("pointerdown",e=>{
    if(e.button!==0)return;
    arrastouMes=false;
    arrasteMes={id:e.pointerId,x:e.clientX,y:e.clientY};
  });
  areaCronograma.addEventListener("pointermove",e=>{
    if(arrasteMes?.id!==e.pointerId)return;
    const delta=e.clientX-arrasteMes.x;
    const passo=Math.max(20,(areaCronograma.querySelector(".cal-timeline-months")?.clientWidth||areaCronograma.clientWidth)/MESES_VISIVEIS);
    if(!arrastouMes && Math.abs(delta)<Math.abs(e.clientY-arrasteMes.y))return;
    const meses=Math.trunc(delta/passo);
    if(!meses)return;
    if(!arrastouMes)areaCronograma.setPointerCapture(e.pointerId);
    arrastouMes=true;
    arrasteMes.x+=meses*passo;
    navegarMeses(mesCentral-meses);
  });
  for(const evento of ["pointerup","pointercancel","pointerleave","lostpointercapture"]){
    areaCronograma.addEventListener(evento,()=>{arrasteMes=null;});
  }
  areaCronograma.addEventListener("click",e=>{
    if(arrastouMes&&e.detail){e.preventDefault();e.stopPropagation();arrastouMes=false;}
  },true);
  $('cal-busca').addEventListener('input',render);$('cal-filtro').addEventListener('change',render);
  $('cal-equip-form').addEventListener('submit',ev=>{ev.preventDefault();const f=ev.currentTarget,p=Object.fromEntries(new FormData(f)),id=p.id;if(!podeAcaoCalibracoes(id?'editar':'adicionar'))return;delete p.id;p.ativo=f.elements.ativo.checked;salvarForm(f,$('cal-equip-dialog'),async()=>{const r=await api(id?'/'+id:'',{method:id?'PUT':'POST',body:JSON.stringify(p)});selecionado=r.id;});});
  function atualizarVencimentoAutomatico(){const f=$('cal-cert-form'),data=f.elements.data_calibracao.value;f.elements.data_recalibracao.value=proximaCalibracao(data) || '';f.elements.data_recalibracao.min=data;}
  for(const evento of ['input','change'])$('cal-cert-form').elements.data_calibracao.addEventListener(evento,atualizarVencimentoAutomatico);
  $('cal-cert-form').addEventListener('submit',ev=>{
    ev.preventDefault();const f=ev.currentTarget,p=new FormData(f);
    if (!podeAcaoCalibracoes(f.dataset.certificado?'editar':'adicionar')) return;
    if(f.dataset.certificado){
      const dados=Object.fromEntries(['data_calibracao','data_recalibracao','numero','laboratorio','observacoes'].map(nome=>[nome,p.get(nome)]));
      salvarForm(f,$('cal-cert-dialog'),()=>api('/certificados/'+encodeURIComponent(f.dataset.certificado),{method:'PUT',body:JSON.stringify(dados)}));return;
    }
    const id=p.get('equipamento_id'),file=f.elements.arquivo.files[0],link=String(p.get('link_externo')||'').trim();
    if((!file&&!link)||(file&&link)){f.querySelector('.cal-form-error').textContent='Escolha um PDF ou informe um link HTTPS.';return;}
    if(file && (file.size>20*1024*1024||!/\.pdf$/i.test(file.name))){f.querySelector('.cal-form-error').textContent='Envie um PDF de até 20 MB.';return;}
    p.delete('equipamento_id');if(!file)p.delete('arquivo');salvarForm(f,$('cal-cert-dialog'),()=>api('/'+id+'/certificados',{method:'POST',body:p}));
  });
  root.querySelectorAll('dialog').forEach(d=>{d.addEventListener('cancel',e=>{if(d.dataset.busy)e.preventDefault();});d.addEventListener('click',e=>{if(e.target===d){const r=d.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)fecharDialog(d);}});});
  document.querySelector('[data-tool-tab="calibracoes"]')?.addEventListener('click',()=>{if(!carregado)carregar();});
  render();
  if (root.classList.contains('active')) carregar();
  return {
    permitido,pronto:()=>carregamentoConcluido,
    capturar:()=>({selecionado,busca:$('cal-busca').value,filtro:$('cal-filtro').value,mes:mesCentral}),
    preparar(){
      $('cal-busca').value='';$('cal-filtro').value='todos';selecionado=equipamentos.find(e=>e.id===selecionado&&Number(e.ativo))?.id || equipamentos.find(e=>Number(e.ativo))?.id || null;render();
      if(!equipamentos.length){
        const data = hoje();
        const certificado = {id:'tour-exemplo',data_calibracao:data,data_recalibracao:proximaCalibracao(data),numero:'EXEMPLO',laboratorio:'Laboratório de exemplo',arquivo_nome:'certificado-exemplo.pdf',tem_documento:1};
        const exemplo = {nome:'Luxímetro de exemplo',modelo:'MLM-1011',fabricante:'MINIPA',numero_serie:'EXEMPLO-001',tipo:'luximetro',ativo:1,historico:[certificado]};
        $('cal-cards').innerHTML=renderCartaoEquipamento(exemplo,situacaoEquipamento(exemplo,data),null,true);
        $('cal-inspector').innerHTML='<p class="cal-tour-example-label">Exemplo do tour · sem dados cadastrados</p><h4>Luxímetro de exemplo</h4><div class="cal-actions"><button class="cal-btn" type="button" data-cal-action="editar" title="Editar equipamento">Editar</button></div><div class="cal-history-title"><h4>Histórico</h4><button class="cal-btn cal-primary" type="button" data-cal-action="certificado">+ Certificado</button></div>'+renderCertificado(certificado);
        $('cal-inspector').querySelectorAll('a').forEach(a=>a.removeAttribute('href'));
      }
    },
    equipamento:()=>equipamentos.find(e=>e.id===selecionado) || {nome:'Luxímetro de exemplo',modelo:'MLM-1011',fabricante:'MINIPA',numero_serie:'EXEMPLO-001',codigo:'',tipo:'luximetro',observacoes:'',ativo:1},
    restaurar(estado){selecionado=estado.selecionado;$('cal-busca').value=estado.busca;$('cal-filtro').value=estado.filtro;mesCentral=estado.mes;anoCronograma=Math.floor(mesCentral/12);render();}
  };
}
