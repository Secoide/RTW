let eventos = null;

export function initBuscaOSMaterial() {
  const select = document.getElementById('cbxOS');
  if (!select || document.getElementById('materialOSBusca')) return;
  eventos?.abort();
  eventos = new AbortController();
  const root = document.createElement('div');
  root.className = 'material-os-combobox';
  select.before(root);
  root.appendChild(select);
  select.hidden = true;
  root.insertAdjacentHTML('beforeend', '<input id="materialOSBusca" type="text" role="combobox" aria-label="Buscar OS pelo número ou descrição" aria-autocomplete="list" aria-expanded="false" aria-controls="materialOSOpcoes" placeholder="Buscar OS por número ou descrição" autocomplete="off"><ul id="materialOSOpcoes" role="listbox" aria-label="Ordens de serviço" hidden></ul>');
  const input = root.querySelector('input');
  const lista = root.querySelector('ul');
  const normalizar = valor => String(valor).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  let resultados = [], ativo = -1;
  const sincronizar = () => { input.value = select.value ? select.selectedOptions[0]?.textContent || '' : ''; };
  const fechar = () => {
    lista.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    sincronizar();
  };
  const destacar = () => {
    lista.querySelectorAll('[role="option"]').forEach((el, i) => el.setAttribute('aria-selected', String(i === ativo)));
    const alvo = lista.children[ativo];
    if (alvo && resultados.length) {
      input.setAttribute('aria-activedescendant', alvo.id);
      alvo.scrollIntoView({ block: 'nearest' });
    }
  };
  const abrir = (busca = '') => {
    resultados = [...select.options].filter(option => !option.disabled && normalizar(option.textContent).includes(normalizar(busca)));
    lista.replaceChildren();
    resultados.forEach((option, index) => {
      const li = document.createElement('li');
      li.id = `materialOSOpcao${index}`;
      li.setAttribute('role', 'option');
      li.dataset.index = String(index);
      li.textContent = option.textContent;
      lista.appendChild(li);
    });
    if (!resultados.length) {
      const li = document.createElement('li');
      li.textContent = 'Nenhuma OS encontrada.';
      lista.appendChild(li);
    }
    ativo = resultados.length ? 0 : -1;
    lista.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    destacar();
  };
  const escolher = index => {
    const option = resultados[index];
    if (!option) return;
    select.value = option.value;
    fechar();
    $(select).trigger('change');
    input.focus();
  };
  const on = (el, tipo, handler) => el.addEventListener(tipo, handler, { signal: eventos.signal });
  on(input, 'click', () => { abrir(); input.select(); });
  on(input, 'input', () => abrir(input.value));
  on(input, 'keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); fechar(); }
    if (event.key === 'Tab') fechar();
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (lista.hidden) { abrir(); return; }
      if (!resultados.length) return;
      ativo = (ativo + (event.key === 'ArrowDown' ? 1 : -1) + resultados.length) % resultados.length;
      destacar();
    }
    if (event.key === 'Enter' && !lista.hidden) { event.preventDefault(); escolher(ativo); }
  });
  on(lista, 'mousedown', event => event.preventDefault());
  on(lista, 'click', event => {
    const item = event.target.closest('[data-index]');
    if (item) escolher(Number(item.dataset.index));
  });
  on(document, 'click', event => {
    if (!root.isConnected) { eventos.abort(); return; }
    if (!root.contains(event.target)) fechar();
  });
  $(select).off('change.materialOSBusca').on('change.materialOSBusca', sincronizar);
  sincronizar();
}
