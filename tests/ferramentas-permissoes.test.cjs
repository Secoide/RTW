const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');const vm=require('node:vm');
const root=path.join(__dirname,'..');const source=fs.readFileSync(path.join(root,'public/client/js/state/role.js'),'utf8').replace(/export /g,'');const html=fs.readFileSync(path.join(root,'public/client/pages/ferramentas.html'),'utf8');
function abas(){return [...html.matchAll(/<button[^>]*data-tool-tab="(calibracoes|paineis|numdocs)"[^>]*>/g)].map(m=>{const attrs=Object.fromEntries([...m[0].matchAll(/([\w-]+)="([^"]*)"/g)].map(a=>[a[1],a[2]]));return {dataset:{permission:attrs['data-permission'],feature:attrs['data-feature']},getAttribute:k=>attrs[k] || null};});}
function contexto(permissoes){const ctx=vm.createContext({sessionStorage:{getItem:k=>({id_usuario:'123',nivel_acesso:'Engenharia'})[k] || null},localStorage:{getItem:()=>null}});vm.runInContext(source,ctx);ctx.permissoesTeste=permissoes;vm.runInContext('permissoesDinamicas=permissoesTeste',ctx);return ctx;}
test('all three tool tabs inherit menu.ferramentas while retaining their contract keys',()=>{const tabs=abas();assert.equal(tabs.length,3);assert.deepEqual(tabs.map(t=>t.dataset.feature),['tool.calibracoes','tool.paineis','tool.numdocs']);assert(tabs.every(t=>t.dataset.permission==='menu.ferramentas'));});
test('Engineering with access to Ferramentas sees all three tabs',()=>{const ctx=contexto({'menu.ferramentas':{configurado:true,visualizar:true}});for(const tab of abas()){ctx.tabTeste=tab;assert.equal(vm.runInContext('permissaoDoElemento(tabTeste)',ctx),true);}});
test('an explicit denial of Ferramentas still hides all tabs',()=>{const ctx=contexto({'menu.ferramentas':{configurado:true,visualizar:false}});for(const tab of abas()){ctx.tabTeste=tab;assert.equal(vm.runInContext('permissaoDoElemento(tabTeste)',ctx),false);}});
test('a regra individual de Calibrações não altera as outras abas',()=>{
 const ctx=contexto({'menu.ferramentas':{configurado:true,visualizar:true},'tool.calibracoes':{configurado:true,visualizar:false}});
 for(const tab of abas()){ctx.tabTeste=tab;assert.equal(vm.runInContext('permissaoDoElemento(tabTeste)',ctx),tab.dataset.feature!=='tool.calibracoes');}
});
test('Ferramentas em consulta permite navegar e desabilita os controles de escrita', () => {
  const ctx = contexto({ 'menu.ferramentas': { configurado: true, visualizar: true, adicionar: false, editar: false, excluir: false } });
  assert.equal(vm.runInContext("podeAcaoFerramentas('visualizar')", ctx), true);
  for (const acao of ['adicionar', 'editar', 'excluir']) {
    ctx.botao = { dataset: { ferramentasAcao: acao } };
    assert.equal(vm.runInContext('permissaoDoElemento(botao)', ctx), false, acao);
  }
});

test('os controles leem a permissão da própria aba quando há regra específica', () => {
  const ctx = contexto({
    'menu.ferramentas': { configurado: true, visualizar: true },
    'tool.paineis': { configurado: true, visualizar: true, editar: true },
    'tool.numdocs': { configurado: true, visualizar: false }
  });
  ctx.botao = {
    dataset: { ferramentasAcao: 'editar' },
    closest: () => ({ dataset: { ferramentasRecurso: 'tool.paineis' } })
  };
  assert.equal(vm.runInContext('permissaoDoElemento(botao)', ctx), true);
  assert.equal(vm.runInContext("podeAcaoFerramentas('visualizar', 'tool.numdocs')", ctx), false);
  assert.equal(vm.runInContext("podeAcaoFerramentas('editar', 'tool.numdocs')", ctx), false);
});

test('Ferramentas oculta abas fora do contrato e abre a primeira aba contratada', () => {
  const tabs = ['calibracoes', 'paineis', 'numdocs'].map(nome => {
    const classes = new Set();
    return {
      hidden: true,
      dataset: { toolTab: nome, feature: `tool.${nome}` },
      classList: { contains: classe => classes.has(classe), remove: classe => classes.delete(classe) },
      click: () => classes.add('active')
    };
  });
  const ctx = vm.createContext({
    sessionStorage: { getItem: () => JSON.stringify({ modo_saas: true, recursos: ['tool.paineis'] }) },
    document: { querySelectorAll: () => tabs }
  });
  const codigo = fs.readFileSync(path.join(root, 'public/client/js/bootstrap/ferramentas-init.js'), 'utf8')
    .replace(/^import .+\r?\n/gm, '').replace('export async function', 'async function');
  vm.runInContext(codigo, ctx);
  vm.runInContext('aplicarBloqueiosFerramentas()', ctx);
  assert.deepEqual(tabs.map(aba => aba.hidden), [true, false, true]);
  assert.equal(tabs[1].classList.contains('active'), true);
});

test('Painéis exige as ações de Ferramentas e mantém a consulta de seleção da Programação', async () => {
  function carregar(arquivo, dependencias) {
    const module = { exports: {} };
    vm.runInNewContext(fs.readFileSync(path.join(root, arquivo), 'utf8'), { module, require: nome => dependencias[nome] });
    return module.exports;
  }

  let ferramentas = { configurado: true, visualizar: true };
  let paineis;
  let saas;
  const modelo = {
    async listarMinhasPermissoes() {
      return { 'menu.ferramentas': ferramentas, 'tool.paineis': paineis, 'menu.programacao': { configurado: true, visualizar: true } };
    }
  };
  const middleware = carregar('src/server/middlewares/nivel.middleware.js', {
    '../config/db': {},
    '../models/permissoes.model': modelo,
    '../services/programacao-permissoes.service': require('../src/server/services/programacao-permissoes.service'),
    '../services/rh-permissoes.service': require('../src/server/services/rh-permissoes.service')
  });

  const rotas = new Map();
  const globais = [];
  const router = { use(...handlers) { globais.push(...handlers); } };
  for (const metodo of ['get', 'post', 'put', 'patch', 'delete']) {
    router[metodo] = (url, ...handlers) => rotas.set(`${metodo} ${url}`, [...globais, ...handlers]);
  }
  const continuar = (_req, _res, next) => next();
  const multer = () => ({ single: () => continuar });
  multer.memoryStorage = () => ({});
  carregar('src/server/routes/paineisEletricos.routes.js', {
    express: { Router: () => router }, multer,
    '../middlewares/auth.middleware': continuar,
    '../middlewares/nivel.middleware': middleware,
    '../models/permissoes.model': modelo,
    '../services/ferramentas-permissoes.service': require('../src/server/services/ferramentas-permissoes.service'),
    '../middlewares/uploudfotos.middleware': { array: () => continuar },
    '../controllers/paineisEletricos.controller': new Proxy({}, { get: () => (_req, res) => res.json({}) }),
    '../services/paineisDiagramas.service': { async listar() { return []; } }
  });

  async function consultar(rota) {
    const req = { user: { id: 12, role: 6, saas }, params: { id: 4 } };
    const res = { codigo: 200, status(codigo) { this.codigo = codigo; return this; }, json() {} };
    const fila = [...rotas.get(rota)];
    function next(erro) { if (erro) throw erro; return fila.shift()(req, res, next); }
    await next();
    return res.codigo;
  }

  assert.equal(await consultar('get /'), 200);
  assert.equal(await consultar('get /:id/diagramas'), 200);
  for (const rota of ['get /proximo-numero', 'post /', 'patch /:id/checklist', 'post /:id/diagramas', 'delete /:id']) {
    assert.equal(await consultar(rota), 403, rota);
  }
  ferramentas = { configurado: true, visualizar: true, adicionar: true, editar: true, excluir: true };
  assert.equal(await consultar('post /'), 200);
  assert.equal(await consultar('patch /:id/checklist'), 200);
  assert.equal(await consultar('delete /:id'), 200);
  ferramentas = { configurado: true, visualizar: false };
  assert.equal(await consultar('get /'), 403);
  assert.equal(await consultar('get /selecao-os'), 200);
  ferramentas = { configurado: true, visualizar: true };
  paineis = { configurado: true, visualizar: true, editar: true };
  assert.equal(await consultar('patch /:id/checklist'), 200);
  assert.equal(await consultar('post /'), 403);
  saas = { modo_saas: true, empresa: { id_empresa_saas: 2 }, recursos: ['menu.ferramentas'] };
  assert.equal(await consultar('get /'), 403);
  assert.equal(await consultar('patch /:id/checklist'), 403);
});
