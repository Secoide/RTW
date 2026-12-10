const MaterialOS = require("../models/materialOS.model");

function permissoesLista(lista, usuario, contexto) {
  const criador = Boolean(usuario?.id && lista.criado_por && String(usuario.id) === String(lista.criado_por));
  const setor = String(contexto?.setor || "").normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase();
  const setores = { orcamento: ["orcamento", "orcamentos"], engenharia: ["engenharia"], estoque: ["estoque", "almoxarifado"], compras: ["compras"] };
  const administrador = Number(usuario?.id) === 999 || Number(usuario?.role) === 99;
  return {
    pode_gerenciar: criador,
    pode_mudar_estagio: criador || Boolean(usuario?.id && setores[lista.status]?.includes(setor)),
    pode_separar: lista.status === 'estoque' && (administrador || criador || Boolean(usuario?.id && setores.estoque.includes(setor)))
  };
}

function exigirPermissaoLista(acao) {
  return async function (req, res, next) {
    try {
      const lista = await MaterialOS.getListaById(req.params.id);
      if (!lista) return res.status(404).json({ erro: "Lista não encontrada." });
      const contexto = await MaterialOS.buscarContextoSetorUsuario(req.user.id);
      const permissoes = permissoesLista(lista, req.user, contexto);
      if (!permissoes[acao]) {
        return res.status(403).json({ erro: acao === 'pode_separar'
          ? 'Somente o criador da lista, o setor Almoxarifado/Estoque ou o administrador pode iniciar ou encerrar a separação.'
          : acao === "pode_mudar_estagio"
          ? "Somente o criador ou um usuário do setor do estágio atual pode mudar o estágio."
          : "Somente o usuário que criou a lista pode realizar esta ação." });
      }
      req.listaMaterial = lista;
      next();
    } catch (erro) {
      console.error("Erro ao verificar permissão da lista:", erro);
      res.status(500).json({ erro: "Não foi possível verificar a permissão da lista." });
    }
  };
}

async function exigirResponsavelItemEstoque(req, res, next) {
  try {
    const item = await MaterialOS.getMaterialOSById(req.params.id);
    if (!item) return res.status(404).json({ erro: 'Material não encontrado.' });
    const lista = item.id_lista ? await MaterialOS.getListaById(item.id_lista) : null;
    if (lista?.status !== 'estoque') return next();
    const responsavel = Boolean(req.user?.id && lista.responsavel_id && String(req.user.id) === String(lista.responsavel_id));
    if (responsavel) return next();
    // Separar materiais e registrar OC continuam disponíveis; editar o cadastro do item não.
    const campos = Object.keys(req.body || {});
    const operacional = req.method === 'PUT' && campos.length > 0 &&
      campos.every(campo => ['quantidade_separada', 'oc', 'quantidade'].includes(campo)) &&
      (!Object.hasOwn(req.body, 'quantidade') || Number(req.body.quantidade) === Number(item.quantidade)) &&
      campos.some(campo => campo === 'quantidade_separada' || campo === 'oc');
    if (operacional) return next();
    return res.status(403).json({ erro: 'Somente o responsável pela lista pode editar ou excluir materiais no estágio Estoque.' });
  } catch (erro) {
    console.error('Erro ao verificar responsável pelo material:', erro);
    return res.status(500).json({ erro: 'Não foi possível verificar a permissão do material.' });
  }
}

async function exigirConferenteEstoque(req, res, next) {
  try {
    const contexto = await MaterialOS.buscarContextoSetorUsuario(req.user.id);
    if (!permissoesLista({ status: 'estoque' }, req.user, contexto).pode_separar) {
      return res.status(403).json({ erro: 'Somente o Estoque ou um administrador pode registrar a conferência.' });
    }
    next();
  } catch (erro) {
    console.error('Erro ao verificar permissão da conferência:', erro);
    res.status(500).json({ erro: 'Não foi possível verificar a permissão da conferência.' });
  }
}

module.exports = { permissoesLista, exigirPermissaoLista, exigirResponsavelItemEstoque, exigirConferenteEstoque };
