/* GradHub Rodapé: joga as fotos, escolhe os modelos, aperta Diagramar e sai JPEG 300 dpi.
   Os campos de texto seguem o mesmo formato e a mesma conta de desenho da Diagramação do GradHub.
   Tudo roda no próprio computador: nenhuma foto sai da máquina. */
const $ = (s) => document.querySelector(s);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const fotos = []; // { arquivo, nome, url, el }
const extras = {}; // fotos fixas das outras janelas (ex.: foto da turma): extras[modeloId][janela] = File
const imgs = {};
let atual = 0, ocupado = false;

/* ---------- modelos ---------- */
const COR = (v, p) => (typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v) ? v : p);
function limparCampos(lista) {
  const fin = (v) => typeof v === "number" && Number.isFinite(v);
  return (lista || []).filter((c) => c && /^[a-z_]{1,20}$/.test(c.chave || "") && [c.x, c.y, c.w, c.h, c.tam].every(fin)).map((c) => ({
    ...c,
    escopo: c.escopo === "album" ? "album" : "pagina", lote: c.lote === true,
    cor: COR(c.cor, "#222222"), contornoCor: COR(c.contornoCor, "#ffffff"), brilhoCor: COR(c.brilhoCor, "#ffffff"),
    alinh: ["left", "center", "right"].includes(c.alinh) ? c.alinh : "center",
    linhas: Number.isInteger(c.linhas) ? clamp(c.linhas, 1, 8) : 1,
    espaco: fin(c.espaco) ? c.espaco : 0, traco: fin(c.traco) ? c.traco : 0, contorno: fin(c.contorno) ? c.contorno : 0,
    brilho: fin(c.brilho) ? c.brilho : 0, rot: fin(c.rot) ? c.rot : 0, esticar: fin(c.esticar) ? c.esticar : 1,
    linha: COR(c.linha, ""), linhaCor2: COR(c.linhaCor2, ""), linhaEsp: fin(c.linhaEsp) ? c.linhaEsp : 0.0012,
    padrao: typeof c.padrao === "string" ? c.padrao : "",
  }));
}
/* Assinaturas dos diplomas (professoras e diretora): em vez de "Profª: Nome" numa linha só, fica como no certificado
   impresso — embaixo da linha, centralizado, "Professora:" e na linha de baixo o nome. A pessoa digita só o nome. */
const CARGO_ASSINATURA = { professora: "Professora:", segunda_professora: "Professora:", terceira_professora: "Professora:", diretora: "Diretora:" };
function arrumarAssinatura(c, m) {
  const cargo = CARGO_ASSINATURA[c.chave];
  if (!cargo) return c;
  // altura certinha para as duas linhas no tamanho do modelo, começando logo abaixo da linha da assinatura
  return { ...c, cargo, continua: false, padrao: "", alinh: "center", linhas: 2, h: Math.max(c.h, (2.4 * c.tam * m.W) / m.H) };
}
// a coordenadora vira uma assinatura igual às outras: cargo do modelo em cima ("Coordenadora pedagógica:") e o nome embaixo
function arrumarCoordenadora(campos) {
  const cargo = campos.find((c) => c.chave === "coordenadora_cargo" && c.fixo), nome = campos.find((c) => c.chave === "coordenadora");
  if (!cargo || !nome) return campos;
  const txt = cargo.padrao.toLocaleLowerCase("pt-BR").replace(/^./, (l) => l.toLocaleUpperCase("pt-BR")).replace(/:?$/, ":");
  return campos.map((c) => c === cargo ? { ...c, oculto: true }
    : c === nome ? { ...c, cargo: txt, continua: false, padrao: "", alinh: "center", linhas: 2, linha: cargo.linha, linhaCor2: cargo.linhaCor2, linhaEsp: cargo.linhaEsp } : c);
}
// modelos em que a foto ocupa a página inteira e a arte fica por cima (rodapés, "Foto 15x21"...)
const fotoInteira = (m) => Array.isArray(m.janelas) && m.janelas.length === 1 && m.janelas[0].x <= 0.001 && m.janelas[0].y <= 0.001 && m.janelas[0].w >= 0.999 && m.janelas[0].h >= 0.999;
// versão de teste: só os dois modelos "Foto 15x21" (5º ano e Formatura ABC)
const SO_ESTES = ["Foto 15x21 - 5º ano", "Foto 15x21 - Formatura ABC", "Foto 15x21 - Logo da escola"];
const MODELOS = [...MODELOS_PSD, ...MODELOS_GRADHUB].filter((m) => SO_ESTES.includes(m.nome)).map((m) => ({
  ...m, rodape: m.rodape || /^rodap/i.test(m.nome) || fotoInteira(m), campos: arrumarCoordenadora(limparCampos(m.campos).map((c) => arrumarAssinatura(c, m))), janelas: Array.isArray(m.janelas) ? m.janelas : [],
}));
// nome digitado sem o cargo na frente (quem digitou "Profª: Ana" antes continua certo)
const semCargo = (v) => String(v || "").replace(/^\s*(prof(a|ª|\.ª|essora)?|diretora|coordenadora( pedag[oó]gica)?)\s*:?\s*/i, "").trim();

/* Assinaturas em grade, cada uma com espaço livre em cima da linha para assinar de caneta.
   Usa a área onde o modelo põe as assinaturas (professoras + diretora + coordenadora) e divide entre as que estão
   valendo (1, 2 ou 3 professoras): até 3 lado a lado; mais que isso, em duas fileiras. */
const ORDEM_ASSINATURA = ["professora", "segunda_professora", "terceira_professora", "diretora", "coordenadora"];
function camposArrumados(m) {
  const todas = m.campos.filter((c) => c.cargo);
  if (!todas.length) return m.campos;
  const x0 = Math.min(...todas.map((c) => c.x)), x1 = Math.max(...todas.map((c) => c.x + c.w));
  const y0 = Math.min(...todas.map((c) => c.y)) - 0.012, y1 = Math.max(...todas.map((c) => c.y + c.h)) + 0.004;
  const ativas = todas.filter((c) => campoAtivo(m, c)).sort((a, b) => ORDEM_ASSINATURA.indexOf(a.chave) - ORDEM_ASSINATURA.indexOf(b.chave));
  // duas colunas, como no modelo: professoras uma embaixo da outra na esquerda; diretora e coordenadora na direita
  const colunas = [ativas.filter((c) => /professora/.test(c.chave)), ativas.filter((c) => !/professora/.test(c.chave))];
  const novo = new Map();
  // mesma letra em todas as assinaturas: a da coluna mais cheia (texto ocupa até 55% do espaço; o resto é para assinar)
  const maisCheia = Math.max(...colunas.map((l) => l.length)), chMin = (y1 - y0) / maisCheia;
  const tamTodas = Math.min(...ativas.map((c) => c.tam), (chMin * 0.55 * m.H) / (2.3 * m.W));
  for (const lista of colunas) {
    if (!lista.length) continue;
    const base = todas.find((c) => (/professora/.test(c.chave) === /professora/.test(lista[0].chave))) || lista[0];
    const ch = (y1 - y0) / lista.length;
    lista.forEach((c, i) => {
      const tam = tamTodas, alto = (2.35 * tam * m.W) / m.H;
      const linha = y0 + i * ch + ch - alto - 0.003;
      novo.set(c, { ...c, x: base.x, w: base.w, y: linha, h: alto, tam });
    });
  }
  return m.campos.map((c) => novo.get(c) || c);
}
const campoLote = (m) => m.campos.find((c) => c.lote);

/* ---------- configuração guardada ---------- */
const PADRAO = { modelos: ["azul-15x21"], valores: {}, tam: {}, fonte: {}, fontesPc: [], subir: {}, pos: {}, saida: "Fotos diagramadas", previaModelo: "" };
const cfg = (() => { try { return Object.assign({}, PADRAO, JSON.parse(localStorage.getItem("gh-rodape3") || "{}")); } catch { return { ...PADRAO }; } })();
const guardar = () => { try { localStorage.setItem("gh-rodape3", JSON.stringify(cfg)); } catch {} };

/* ---------- fontes ---------- */
const FAMILIA = {
  "GH Britannic": "'GH Britannic', 'Britannic Bold', sans-serif", "GH Texto": "'GH Texto', 'Segoe UI', sans-serif",
  "Short Stack": "'Short Stack', 'Comic Sans MS', cursive", "Francois One": "'Francois One', 'Arial Narrow', sans-serif",
  "Source Sans 3": "'Source Sans 3', 'Segoe UI', Arial, sans-serif", Sacramento: "'Sacramento', 'Segoe Script', cursive",
  Damion: "'Damion', 'Brush Script MT', cursive", Chewy: "'Chewy', 'Comic Sans MS', cursive", Cookie: "'Cookie', 'Segoe Script', cursive",
  "Fraunces Macia": "'Fraunces Macia', 'Cooper Black', Georgia, serif", "Varela Round": "'Varela Round', Arial, sans-serif",
  Gelasio: "'Gelasio', Georgia, serif", Poppins: "'Poppins', sans-serif", Inter: "'Inter', sans-serif", Prata: "'Prata', Georgia, serif",
};
const familia = (id) => FAMILIA[id] || `'${id}', 'Poppins', sans-serif`;
const fonteDe = (c) => (cfg.fonte && cfg.fonte[c.chave]) || c.fonte;
const FONTES_GRADHUB = [
  ["GH Britannic", "Britannic (nome do rodapé)"], ["GH Texto", "Myriad / Segoe (escola do rodapé)"],
  ["Poppins", "Poppins"], ["Inter", "Inter"], ["Source Sans 3", "Source Sans 3"], ["Francois One", "Francois One"],
  ["Varela Round", "Varela Round"], ["Prata", "Prata"], ["Gelasio", "Gelasio"], ["Fraunces Macia", "Fraunces"],
  ["Sacramento", "Sacramento"], ["Damion", "Damion"], ["Cookie", "Cookie"], ["Chewy", "Chewy"], ["Short Stack", "Short Stack"],
];
// fontes comuns do Windows/Office: só aparecem as que existem neste computador
const FONTES_COMUNS = ["Agency FB","Algerian","Arial","Arial Black","Arial Narrow","Arial Rounded MT Bold","Bahnschrift","Baskerville Old Face",
  "Bauhaus 93","Bell MT","Berlin Sans FB","Bernard MT Condensed","Blackadder ITC","Bodoni MT","Book Antiqua","Bookman Old Style","Bradley Hand ITC",
  "Britannic Bold","Broadway","Brush Script MT","Calibri","Californian FB","Calisto MT","Cambria","Candara","Castellar","Centaur","Century",
  "Century Gothic","Century Schoolbook","Chiller","Colonna MT","Comic Sans MS","Consolas","Constantia","Cooper Black","Copperplate Gothic Bold",
  "Corbel","Courier New","Curlz MT","Edwardian Script ITC","Elephant","Engravers MT","Felix Titling","Footlight MT Light","Forte","Franklin Gothic Medium",
  "Freestyle Script","French Script MT","Gabriola","Garamond","Georgia","Gigi","Gill Sans MT","Gloucester MT Extra Condensed","Goudy Old Style",
  "Goudy Stout","Harlow Solid Italic","Harrington","High Tower Text","Impact","Imprint MT Shadow","Informal Roman","Ink Free","Jokerman","Juice ITC",
  "Kristen ITC","Kunstler Script","Lucida Bright","Lucida Calligraphy","Lucida Console","Lucida Fax","Lucida Handwriting","Lucida Sans","Lucida Sans Unicode",
  "Magneto","Maiandra GD","Matura MT Script Capitals","Mistral","Modern No. 20","Monotype Corsiva","Niagara Engraved","Old English Text MT","Onyx",
  "Palace Script MT","Palatino Linotype","Papyrus","Parchment","Perpetua","Perpetua Titling MT","Playbill","Poor Richard","Pristina","Rage Italic",
  "Ravie","Rockwell","Rockwell Extra Bold","Script MT Bold","Segoe Print","Segoe Script","Segoe UI","Segoe UI Black","Segoe UI Light","Showcard Gothic",
  "Sitka Text","Snap ITC","Stencil","Sylfaen","Tahoma","Tempus Sans ITC","Times New Roman","Trebuchet MS","Tw Cen MT","Verdana","Viner Hand ITC",
  "Vivaldi","Vladimir Script","Wide Latin"];
const existeFonte = (() => {
  const x = document.createElement("canvas").getContext("2d"), txt = "mmmmmmmmmlliWWQgçÁ", larg = {};
  for (const b of ["monospace", "serif", "sans-serif"]) { x.font = `40px ${b}`; larg[b] = x.measureText(txt).width; }
  return (f) => ["monospace", "serif", "sans-serif"].some((b) => { x.font = `40px '${f}', ${b}`; return x.measureText(txt).width !== larg[b]; });
})();
let fontesPc = [...new Set([...FONTES_COMUNS.filter(existeFonte), ...(cfg.fontesPc || [])])].sort((a, b) => a.localeCompare(b));
async function buscarTodasFontes() {
  if (!window.queryLocalFonts) { alert("Este Chrome não deixa listar as fontes do computador. Atualize o Chrome."); return; }
  try {
    const nomes = [...new Set((await queryLocalFonts()).map((f) => f.family))];
    cfg.fontesPc = nomes; guardar();
    fontesPc = [...new Set([...fontesPc, ...nomes])].sort((a, b) => a.localeCompare(b));
    montarCampos();
  } catch { alert("O Chrome não deu permissão para ver as fontes. Clique de novo e escolha Permitir."); }
}
function opcoesFonte(atual) {
  const opt = ([v, r]) => `<option value="${esc(v)}" style="font-family:${esc(familia(v))}" ${v === atual ? "selected" : ""}>${esc(r)}</option>`;
  const conhecidas = new Set([...FONTES_GRADHUB.map((f) => f[0]), ...fontesPc]);
  const extra = atual && !conhecidas.has(atual) ? opt([atual, atual]) : "";
  return extra + `<optgroup label="Fontes do GradHub">${FONTES_GRADHUB.map(opt).join("")}</optgroup>` +
    `<optgroup label="Fontes do computador (${fontesPc.length})">${fontesPc.map((f) => opt([f, f])).join("")}</optgroup>`;
}
const fontesProntas = (async () => {
  for (const f of [new FontFace("GH Britannic", "url(fontes/britannic.ttf)"), new FontFace("GH Texto", "url(fontes/texto.ttf)")]) { await f.load(); document.fonts.add(f); }
})();
const fontesCarregadas = new Set();
async function carregarFontes(m) {
  await fontesProntas;
  const pedir = [];
  for (const c of m.campos) for (const peso of [400, 700]) {
    const k = `${peso} 40px ${familia(fonteDe(c))}`;
    if (!fontesCarregadas.has(k)) { fontesCarregadas.add(k); pedir.push(document.fonts.load(k, "AÁãÇg")); }
  }
  await Promise.all(pedir);
}
function imagem(src) {
  if (!imgs[src]) imgs[src] = new Promise((ok, erro) => { const i = new Image(); i.onload = () => ok(i); i.onerror = erro; i.src = src; });
  return imgs[src];
}

/* ---------- tela: modelos ---------- */
const grupos = [...new Set(MODELOS.map((m) => m.grupo))];
$("#modelos").innerHTML = grupos.map((g) => `
  <div class="grupo-titulo"><span>${g}</span><button class="link" data-grupo="${g}">marcar todos</button></div>
  <div class="modelos">${MODELOS.filter((m) => m.grupo === g).map((m) => `
    <label class="modelo"><input type="checkbox" value="${m.id}" ${cfg.modelos.includes(m.id) ? "checked" : ""}>
    <img src="${m.mini}" alt="" loading="lazy"><span>${m.nome}</span></label>`).join("")}</div>`).join("");
const escolhidos = () => [...document.querySelectorAll("#modelos input:checked")].map((c) => MODELOS.find((m) => m.id === c.value));
$("#modelos").addEventListener("change", () => { cfg.modelos = escolhidos().map((m) => m.id); guardar(); montarCampos(); atualizar(); });
$("#modelos").addEventListener("click", (e) => {
  const g = e.target.dataset && e.target.dataset.grupo; if (!g) return;
  e.preventDefault();
  const caixas = [...document.querySelectorAll("#modelos input")].filter((c) => MODELOS.find((m) => m.id === c.value).grupo === g);
  const marcar = caixas.some((c) => !c.checked);
  caixas.forEach((c) => (c.checked = marcar));
  $("#modelos").dispatchEvent(new Event("change"));
});

/* ---------- tela: textos em lote (só os campos dos modelos escolhidos) ---------- */
const tamDe = (chave) => cfg.tam[chave] ?? 100;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
function montarCampos() {
  const ms = escolhidos(), porChave = new Map();
  for (const m of ms) for (const c of m.campos) {
    if (c.oculto || !campoAtivo(m, c)) continue; // ex.: "Professora 3" só aparece com 3 professores
    if (!porChave.has(c.chave)) porChave.set(c.chave, { c, modelos: new Set() });
    porChave.get(c.chave).modelos.add(m.nome);
  }
  // nome do aluno primeiro; depois na ordem em que aparecem
  const itens = [...porChave.values()].sort((a, b) => (b.c.lote ? 1 : 0) - (a.c.lote ? 1 : 0));
  $("#linhas").innerHTML = itens.map(({ c, modelos }) => {
    const ondeTem = modelos.size === ms.length ? "" : `<small>só em ${modelos.size} de ${ms.length} modelos</small>`;
    let entrada;
    if (c.lote) entrada = `<span class="fixo">digitado na prévia, um por foto</span>`;
    else if (c.opcoes) entrada = `<select data-valor="${c.chave}">${c.opcoes.split(",").map((o) => `<option ${((cfg.valores[c.chave] ?? c.padrao) === o) ? "selected" : ""}>${esc(o)}</option>`).join("")}</select>`;
    else if (c.fixo) entrada = `<span class="fixo">${esc(c.padrao)} (fixo do modelo)</span>`;
    else {
      const v = c.cargo ? semCargo(cfg.valores[c.chave]) : cfg.valores[c.chave] ?? (c.continua && c.padrao ? c.padrao + " " : "");
      const ph = c.cargo ? `Nome da ${c.cargo.replace(":", "").toLowerCase()}` : c.padrao && !c.continua ? c.padrao.replace(/\n/g, " ") : c.rotulo;
      entrada = c.linhas > 1 && !c.cargo
        ? `<textarea data-valor="${c.chave}" rows="2" placeholder="${esc(ph)}">${esc(v)}</textarea>`
        : `<input type="text" data-valor="${c.chave}" value="${esc(v)}" placeholder="${esc(ph)}" autocomplete="off">`;
    }
    const tam = c.opcoes || c.fixo ? "<span></span>" : `<div class="ajustes">
      <label class="tamanho">Fonte <select data-fonte="${c.chave}">${opcoesFonte(fonteDe(c))}</select></label>
      <label class="tamanho">Letra <input type="range" min="40" max="160" step="2" data-tam="${c.chave}" value="${tamDe(c.chave)}"><output>${tamDe(c.chave)}%</output></label></div>`;
    return `<div class="linha"><span>${esc(c.rotulo || c.chave)}${ondeTem}</span>${entrada}${tam}</div>`;
  }).join("") || `<p class="dica">Escolha pelo menos um modelo.</p>`;
  $("#linhas").querySelectorAll("[data-valor]").forEach((i) => i.addEventListener(i.tagName === "SELECT" ? "change" : "input", () => {
    cfg.valores[i.dataset.valor] = i.value; guardar(); pedirPrevia();
    if (i.tagName === "SELECT") montarCampos();
  }));
  $("#linhas").querySelectorAll("[data-fonte]").forEach((sel) => sel.addEventListener("change", () => {
    cfg.fonte[sel.dataset.fonte] = sel.value; guardar();
    sel.style.fontFamily = familia(sel.value);
    pedirPrevia();
  }));
  $("#linhas").querySelectorAll("[data-fonte]").forEach((sel) => (sel.style.fontFamily = familia(sel.value)));
  if (itens.some(({ c }) => !c.opcoes && !c.fixo)) $("#linhas").insertAdjacentHTML("beforeend",
    `<p class="dica">Não achou a fonte? <button class="link" id="todas-fontes">Mostrar todas as fontes instaladas no computador</button>
     <button class="link" id="fontes-padrao">Voltar as fontes originais dos modelos</button></p>`);
  const bt = $("#todas-fontes"); if (bt) bt.onclick = buscarTodasFontes;
  const bp = $("#fontes-padrao"); if (bp) bp.onclick = () => { cfg.fonte = {}; guardar(); montarCampos(); pedirPrevia(); };
  $("#linhas").querySelectorAll("[data-tam]").forEach((r) => r.addEventListener("input", () => {
    cfg.tam[r.dataset.tam] = +r.value; r.nextElementSibling.textContent = r.value + "%"; guardar(); pedirPrevia();
  }));
  // outras janelas (ex.: a foto da turma no "Aluno e Turma"): uma foto fixa para todas
  $("#extras").innerHTML = ms.filter((m) => m.janelas.length > 1).map((m) => m.janelas.slice(1).map((_, k) => `
    <div class="linha"><span>Foto ${k + 2} fixa<small>${esc(m.nome)}</small></span>
    <label class="botao">${extras[m.id] && extras[m.id][k + 1] ? esc(extras[m.id][k + 1].name) : "Escolher foto (ex.: a da turma)"}
      <input type="file" accept="image/jpeg,image/png" hidden data-extra="${m.id}" data-janela="${k + 1}"></label><span></span></div>`).join("")).join("");
  if (ms.some((m) => m.logoEscola)) $("#extras").insertAdjacentHTML("beforeend", `
    <div class="linha"><span>Logo da escola<small>canto direito do rodapé</small></span>
    <label class="botao">${logoEscola ? "Trocar a logo da escola" : "Escolher a logo da escola"}
      <input type="file" accept="image/png,image/jpeg" hidden id="logo-escola"></label>
    ${logoEscola ? `<span class="logo-escolhida"><img src="${logoEscola}" alt=""><button class="link" id="logo-tirar">tirar</button></span>` : "<span></span>"}</div>`);
  const il = $("#logo-escola");
  if (il) il.addEventListener("change", async () => { const f = il.files[0]; if (f) trocarLogo(await lerLogo(f)); });
  const lt = $("#logo-tirar"); if (lt) lt.onclick = () => trocarLogo("");
  $("#extras").querySelectorAll("[data-extra]").forEach((i) => i.addEventListener("change", () => {
    const f = i.files[0]; if (!f) return;
    (extras[i.dataset.extra] ||= {})[+i.dataset.janela] = f; montarCampos(); pedirPrevia();
  }));
}
$("#saida").value = cfg.saida;
$("#saida").addEventListener("input", () => { cfg.saida = $("#saida").value; guardar(); });

/* ---------- receber fotos ---------- */
const ehFoto = (f) => /\.(jpe?g|png)$/i.test(f.name);
// nome do aluno: a pasta onde a foto está (como sai da Separação: uma pasta por aluno); foto solta: o nome do arquivo
function nomeDoAluno(arquivo, caminho) {
  const partes = (caminho || "").split("/").filter(Boolean);
  if (partes.length >= 2) return partes[partes.length - 2];
  const n = arquivo.name.replace(/\.[^.]+$/, "").replace(/[_]+/g, " ").replace(/\s*\(\d+\)$/, "").trim();
  return /^(img|dsc|_?mg|1r2a|p\d|photo|foto)[\s\d-]*\d+$/i.test(n.replace(/\s/g, "")) || /^\d+$/.test(n) ? "" : n; // nome de câmera não é nome de aluno
}
function adicionar(lista) {
  for (const { arquivo, caminho } of lista) {
    if (!ehFoto(arquivo)) continue;
    const f = { arquivo, nome: nomeDoAluno(arquivo, caminho), url: URL.createObjectURL(arquivo) };
    const el = document.createElement("div");
    el.className = "item";
    el.innerHTML = `<img alt="" title="Ver na prévia"><input type="text" placeholder="Nome do aluno"><button title="Tirar">✕</button>`;
    el.querySelector("img").src = f.url;
    el.querySelector("img").onclick = () => irPara(fotos.indexOf(f), true);
    const campo = el.querySelector("input"); campo.value = f.nome;
    campo.oninput = () => { f.nome = campo.value; if (fotos[atual] === f) { $("#nome-atual").value = f.nome; pedirPrevia(); } };
    el.querySelector("button").onclick = () => {
      fotos.splice(fotos.indexOf(f), 1); el.remove(); URL.revokeObjectURL(f.url);
      if (atual >= fotos.length) atual = Math.max(0, fotos.length - 1);
      atualizar();
    };
    f.el = el; fotos.push(f); $("#lista").append(el);
  }
  atualizar();
}
$("#arquivos").onchange = (e) => { adicionar([...e.target.files].map((arquivo) => ({ arquivo }))); e.target.value = ""; };
$("#pasta").onchange = (e) => { adicionar([...e.target.files].map((arquivo) => ({ arquivo, caminho: arquivo.webkitRelativePath }))); e.target.value = ""; };
const zona = $("#soltar");
["dragenter", "dragover"].forEach((t) => zona.addEventListener(t, (e) => { e.preventDefault(); zona.classList.add("sobre"); }));
["dragleave", "drop"].forEach((t) => zona.addEventListener(t, () => zona.classList.remove("sobre")));
zona.addEventListener("drop", async (e) => {
  e.preventDefault();
  const entradas = [...e.dataTransfer.items].map((i) => i.webkitGetAsEntry && i.webkitGetAsEntry()).filter(Boolean);
  const achados = [];
  const ler = (dir) => new Promise((ok) => { const r = dir.createReader(), tudo = []; const passo = () => r.readEntries((es) => { if (!es.length) return ok(tudo); tudo.push(...es); passo(); }, () => ok(tudo)); passo(); });
  async function andar(ent) {
    if (ent.isFile) achados.push({ arquivo: await new Promise((ok, erro) => ent.file(ok, erro)), caminho: ent.fullPath });
    else for (const filho of await ler(ent)) await andar(filho);
  }
  $("#status").textContent = "Lendo as fotos...";
  for (const ent of entradas) await andar(ent);
  achados.sort((a, b) => a.caminho.localeCompare(b.caminho, "pt-BR", { numeric: true }));
  adicionar(achados);
});

/* ---------- valores dos campos (iguais à Diagramação) ---------- */
function valorBruto(m, c, foto) {
  if (c.lote) return (foto && foto.nome) || "";
  if (c.fixo) return c.padrao;
  const v = cfg.valores[c.chave];
  if (c.cargo) return c.cargo + "\n" + semCargo(v); // "Professora:" em cima, nome embaixo
  if (c.continua && c.padrao && (v || "").trim() === c.padrao.trim()) return c.padrao; // só "Profª:" sem nome
  return v ? v : c.padrao || "";
}
// texto que cita outros campos entre chaves ("Certifico que {nome}, ...")
function valorCampo(m, c, foto) {
  const base = valorBruto(m, c, foto);
  if (!base.includes("{")) return base;
  return base.replace(/\{([a-z_]{1,20})\}/g, (_, k) => {
    const o = m.campos.find((x) => x.chave === k);
    const val = o ? valorBruto(m, o, foto) : "";
    return val || `(${(o && o.rotulo) || k})`;
  });
}
// campo com "se" (ex.: professores=2|3) só aparece quando a escolha bate
function campoAtivo(m, c) {
  if (!c.se) return true;
  const [k, vs] = c.se.split("=");
  const o = m.campos.find((x) => x.chave === k);
  return vs.split("|").includes(cfg.valores[k] ?? (o && o.padrao) ?? "");
}
const subidaDe = (m) => (m.rodape && cfg.subir && cfg.subir[m.id]) || 0; // fração da altura (negativo = sobe)
const posDe = (m, c) => cfg.pos[m.id + "|" + c.chave] || { dx: 0, dy: 0 };

function quebrarLinhas(x, txt, w) {
  const out = [];
  for (const par of String(txt).split("\n")) {
    let linha = "";
    for (const palavra of par.split(" ")) {
      const tent = linha ? linha + " " + palavra : palavra;
      if (!linha || x.measureText(tent).width <= w) linha = tent;
      else { out.push(linha); linha = palavra; }
      while (linha.length > 1 && x.measureText(linha).width > w) {
        let n = linha.length - 1;
        while (n > 1 && x.measureText(linha.slice(0, n)).width > w) n--;
        out.push(linha.slice(0, n)); linha = linha.slice(n);
      }
    }
    out.push(linha);
  }
  return out;
}

/* desenha um campo (mesma conta da Diagramação: o texto encolhe até caber na caixa) e devolve onde ficou */
function desenharCampo(x, m, c, valor) {
  const W = m.W, H = m.H, p = posDe(m, c), ox = p.dx * W, oy = (p.dy + subidaDe(m)) * H;
  if (c.linha) {
    const x0 = c.x * W + ox, x1 = x0 + c.w * W, y0 = c.y * H + oy, esp = Math.max(1, c.linhaEsp * W);
    x.save();
    if (c.linhaCor2) {
      const g = x.createLinearGradient(x0, 0, x1, 0);
      g.addColorStop(0, c.linha + "00"); g.addColorStop(0.12, c.linha); g.addColorStop(0.5, c.linhaCor2); g.addColorStop(0.88, c.linha); g.addColorStop(1, c.linha + "00");
      x.fillStyle = g;
    } else x.fillStyle = c.linha;
    x.fillRect(x0, y0 - esp / 2, x1 - x0, esp);
    x.restore();
  }
  if (!valor) return null;
  const txt = c.maiusc ? valor.toLocaleUpperCase("pt-BR") : valor;
  const est = c.esticar || 1, bw = c.w * W, bh = c.h * H, base = c.tam * W * tamDe(c.chave) / 100;
  x.save();
  const bx = c.x * W + ox, by = c.y * H + oy;
  if (c.rot) { const cx = bx + bw / 2, cy = by + bh / 2; x.translate(cx, cy); x.rotate(c.rot * Math.PI / 180); x.translate(-cx, -cy); }
  x.fillStyle = x.strokeStyle = c.cor;
  x.textAlign = c.alinh; x.textBaseline = "alphabetic"; x.lineJoin = "round"; x.miterLimit = 2;
  let t = base, linhas = [txt];
  for (let n = 0; n < 40; n++) {
    x.font = `${c.negrito ? 700 : 400} ${t}px ${familia(fonteDe(c))}`;
    if ("letterSpacing" in x) x.letterSpacing = (c.espaco * t) + "px";
    linhas = c.linhas > 1 ? quebrarLinhas(x, txt, bw / est) : [txt];
    const larg = Math.max(...linhas.map((l) => x.measureText(l).width)) * est + 2 * (c.contorno || 0) * t;
    const alto = c.base != null ? 0 : linhas.length * t * 1.15;
    if ((larg <= bw + 0.5 && alto <= bh + 0.5 && linhas.length <= c.linhas) || t <= base * 0.3) break;
    t *= 0.94;
  }
  const lh = t * 1.15, met = x.measureText("Hg");
  const asc = met.fontBoundingBoxAscent ?? t * 0.9, desc = met.fontBoundingBoxDescent ?? t * 0.25;
  const ax = c.alinh === "left" ? bx : c.alinh === "right" ? bx + bw : bx + bw / 2;
  const topo = by + (bh - linhas.length * lh) / 2;
  const caixa = { chave: c.chave, x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
  linhas.forEach((ln, j) => {
    const y = c.base != null ? c.base * H + oy + j * lh : topo + j * lh + (lh - asc - desc) / 2 + asc;
    const w = x.measureText(ln).width * est, lx = c.alinh === "left" ? ax : c.alinh === "right" ? ax - w : ax - w / 2;
    caixa.x0 = Math.min(caixa.x0, lx); caixa.x1 = Math.max(caixa.x1, lx + w);
    caixa.y0 = Math.min(caixa.y0, y - t * 0.8); caixa.y1 = Math.max(caixa.y1, y + t * 0.2);
    x.save(); x.translate(ax, y); x.scale(est, 1);
    if (c.brilho) { x.save(); x.shadowColor = c.brilhoCor; for (const b of [c.brilho, c.brilho / 2]) { x.shadowBlur = b * t; x.fillText(ln, 0, 0); } x.restore(); }
    if (c.contorno) { x.strokeStyle = c.contornoCor; x.lineWidth = (2 * c.contorno * t) / est; x.strokeText(ln, 0, 0); }
    else if (c.traco) { x.strokeStyle = c.cor; x.lineWidth = (c.traco * t) / est; x.strokeText(ln, 0, 0); }
    x.fillText(ln, 0, 0);
    x.restore();
  });
  x.restore();
  caixa.centro = ax; caixa.rot = c.rot;
  return caixa;
}

// foto INTEIRA dentro da janela, sem cortar (sobra fica branca); janela inclinada gira junto.
// aj = enquadramento escolhido na prévia: ox/oy de -1 a 1 (quanto andou dentro da sobra) e z (zoom, 1 = foto inteira; mais que isso corta)
function medidasFoto(m, j, fw, fh, aj) {
  const jw = j.w * m.W, jh = j.h * m.H, z = (aj && aj.z) || 1;
  const k = Math.min(jw / fw, jh / fh) * z, w = fw * k, h = fh * k;
  return { jw, jh, w, h, sx: (w - jw) / 2, sy: (h - jh) / 2 };
}
function desenharFoto(x, bmp, m, j, aj) {
  const { jw, jh, w, h, sx, sy } = medidasFoto(m, j, bmp.width, bmp.height, aj);
  x.save();
  x.translate((j.x + j.w / 2) * m.W, (j.y + j.h / 2) * m.H);
  if (j.r) x.rotate(j.r * Math.PI / 180);
  x.beginPath(); x.rect(-jw / 2, -jh / 2, jw, jh); x.clip();
  x.imageSmoothingQuality = "high";
  x.drawImage(bmp, -w / 2 + ((aj && aj.ox) || 0) * sx, -h / 2 + ((aj && aj.oy) || 0) * sy, w, h);
  x.restore();
}
// enquadramento de cada foto vale por modelo (a janela de cada modelo é diferente)
const ajusteDe = (foto, m) => (foto.aj && foto.aj[m.id]) || { ox: 0, oy: 0, z: 1 };

/* Rodapé de foto inteira: o arquivo sai no TAMANHO ORIGINAL da foto, sem cortar e sem sobra branca.
   O rodapé (arte + textos) é ajustado à LARGURA da foto e fica colado embaixo, em qualquer formato.
   As contas continuam nas medidas do modelo: a foto ocupa de topoDe() até m.H, e a página é ampliada por fw / m.W. */
const noTamanhoDaFoto = (m) => m.rodape && fotoInteira(m);
const topoDe = (m, fw, fh) => (noTamanhoDaFoto(m) ? m.H - (fh * m.W) / fw : 0);
/* Foto deitada: com o rodapé na largura toda ele cobriria quase metade da foto. Então ele encolhe (até no máximo
   ~1,45x a proporção que tem numa foto em pé), fica centralizado embaixo e as pontas da arte somem aos poucos. */
const reducaoDe = (m, topo) => (noTamanhoDaFoto(m) ? Math.min(1, (1.45 * (m.H - topo)) / m.H) : 1);
const naReducao = (x, m, r) => { x.translate(m.W / 2, m.H); x.scale(r, r); x.translate(-m.W / 2, -m.H); };
/* Arte do rodapé preparada: a arte dos PSDs acaba reta na base da página. Quando o rodapé sobe, ficaria um corte
   com a foto aparecendo embaixo. Por isso a arte ganha uma faixa na cor da borda dela, que desce até a base da foto.
   suave = pontas laterais sumindo aos poucos (rodapé reduzido das fotos deitadas). */
const FAIXA = 0.45;   // quanto a faixa desce, em fração da altura do modelo (o rodapé sobe até 40%)
const artesProntas = new Map();
function artePronta(m, arte, suave) {
  const chave = m.id + (suave ? "|s" : "|n") + (m.logoEscola ? logoEscola.length : "");
  if (artesProntas.has(chave)) return artesProntas.get(chave);
  const c = document.createElement("canvas"); c.width = m.W; c.height = Math.round(m.H * (1 + FAIXA));
  const x = c.getContext("2d", { willReadFrequently: true }); x.drawImage(arte, 0, 0, m.W, m.H);
  const lin = x.getImageData(0, m.H - 4, m.W, 1).data;
  let x0 = 0, x1 = m.W - 1;
  while (x0 < x1 && lin[x0 * 4 + 3] < 200) x0++;
  while (x1 > x0 && lin[x1 * 4 + 3] < 200) x1--;
  if (x1 - x0 > m.W * 0.3) {
    const k = (x0 + Math.round(m.W * 0.012)) * 4;
    x.fillStyle = `rgb(${lin[k]},${lin[k + 1]},${lin[k + 2]})`;
    // faixa na largura toda, começando um pouco atrás da arte (fecha os cantos arredondados da base)
    x.fillRect(0, Math.round(m.H * 0.975), m.W, c.height);
    x.drawImage(arte, 0, 0, m.W, m.H);
  }
  if (suave) {
    const g = x.createLinearGradient(0, 0, m.W, 0);
    g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(0.06, "#000"); g.addColorStop(0.94, "#000"); g.addColorStop(1, "rgba(0,0,0,0)");
    x.globalCompositeOperation = "destination-in"; x.fillStyle = g; x.fillRect(0, 0, c.width, c.height);
  }
  artesProntas.set(chave, c); return c;
}

/* Arte feita só de peças nos cantos (ex.: um logo de cada lado e o meio vazio)? Então, na foto deitada, em vez de
   encolher tudo para o centro, cada lado vai para o seu canto da foto e os textos ficam no meio. */
const artesCantos = new Map();
function arteDeCantos(m, arte) {
  if (artesCantos.has(m.id)) return artesCantos.get(m.id);
  const L = 256, A = Math.max(1, Math.round((L * m.H) / m.W));
  const c = document.createElement("canvas"); c.width = L; c.height = A;
  const x = c.getContext("2d", { willReadFrequently: true }); x.drawImage(arte, 0, 0, L, A);
  const d = x.getImageData(0, 0, L, A).data;
  const vazia = (col) => { for (let y = 0; y < A; y++) if (d[(y * L + col) * 4 + 3] > 12) return false; return true; };
  let e = L / 2, f = L / 2;
  const ok = vazia(L / 2);
  if (ok) { while (e > 0 && vazia(e - 1)) e--; while (f < L - 1 && vazia(f + 1)) f++; }
  const r = ok && f - e > L * 0.2 && (e > 0 || f < L - 1);   // meio vazio (mais de 20% da largura) e algo em pelo menos um lado
  artesCantos.set(m.id, r); return r;
}

/* Logo da escola: o dono escolhe a imagem uma vez; ela fica guardada neste computador e entra no espaço
   do canto direito dos modelos que têm "logoEscola" (cabe inteira no espaço, alinhada embaixo). */
const CHAVE_LOGO = "gh-diag-logo-escola";
let logoEscola = (() => { try { return localStorage.getItem(CHAVE_LOGO) || ""; } catch { return ""; } })();
const artesComLogo = new Map();
async function arteDoModelo(m) {
  const arte = await imagem(m.arte);
  if (!m.logoEscola || !logoEscola) return arte;
  const chave = m.id + "|" + logoEscola.length + logoEscola.slice(-32);
  if (artesComLogo.has(chave)) return artesComLogo.get(chave);
  const logo = await imagem(logoEscola);
  const c = document.createElement("canvas"); c.width = m.W; c.height = m.H;
  const x = c.getContext("2d"); x.drawImage(arte, 0, 0, m.W, m.H);
  const b = m.logoEscola, k = Math.min(b.w / logo.width, b.h / logo.height);
  const w = logo.width * k, h = logo.height * k;
  x.drawImage(logo, b.x + (b.w - w) / 2, b.y + b.h - h, w, h);
  artesComLogo.set(chave, c); return c;
}
function trocarLogo(dados) {
  logoEscola = dados;
  try { dados ? localStorage.setItem(CHAVE_LOGO, dados) : localStorage.removeItem(CHAVE_LOGO); } catch { alert("Não deu para guardar esta logo. Tente uma imagem menor."); }
  for (const m of MODELOS) if (m.logoEscola) {
    artesCantos.delete(m.id);
    for (const k of [...artesProntas.keys()]) if (k.startsWith(m.id + "|") || k === m.id) artesProntas.delete(k);
  }
  montarCampos(); pedirPrevia();
}
// reduz a logo para no máximo 800 px e guarda como PNG (mantém o fundo transparente)
async function lerLogo(arquivo) {
  const bmp = await createImageBitmap(arquivo);
  const k = Math.min(1, 800 / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas"); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL("image/png");
}

// desenha a página do modelo m. escala/y0 servem para a prévia (menor e, nos rodapés, só a parte de baixo).
async function montar(m, foto, tela, { escala = null, y0 = null, img = null } = {}) {
  await carregarFontes(m);
  const arte = await arteDoModelo(m);
  const proprio = noTamanhoDaFoto(m);
  const bmp0 = img || (proprio ? await createImageBitmap(foto.arquivo, { imageOrientation: "from-image" }) : null);
  const topo = bmp0 ? topoDe(m, bmp0.width, bmp0.height) : 0;
  if (escala == null) escala = proprio ? bmp0.width / m.W : 1;   // arquivo final: 1 ponto da foto = 1 ponto do arquivo
  if (y0 == null) y0 = topo;
  if (proprio && !img && y0 === topo) { tela.width = bmp0.width; tela.height = bmp0.height; }
  else { tela.width = Math.round(m.W * escala); tela.height = Math.round((m.H - y0) * escala); }
  const x = tela.getContext("2d");
  x.setTransform(escala, 0, 0, escala, 0, -y0 * escala);
  x.fillStyle = "#fff"; x.fillRect(0, Math.min(0, topo), m.W, m.H - Math.min(0, topo));
  if (!m.janelas.length) x.drawImage(arte, 0, 0, m.W, m.H);
  for (let i = 0; i < m.janelas.length; i++) {
    const arq = i === 0 ? foto.arquivo : extras[m.id] && extras[m.id][i];
    if (!arq) continue;
    const bmp = i === 0 && bmp0 ? bmp0 : await createImageBitmap(arq, { imageOrientation: "from-image" });
    if (proprio) { x.imageSmoothingQuality = "high"; x.drawImage(bmp, 0, topo, m.W, m.H - topo); }
    else desenharFoto(x, bmp, m, m.janelas[i], i === 0 ? ajusteDe(foto, m) : null);
    if (bmp !== img) bmp.close();
  }
  const r = reducaoDe(m, topo);
  x.save();
  if (r < 1) naReducao(x, m, r);
  if (m.janelas.length) {
    const sub = subidaDe(m) * m.H;
    if (m.rodape && r < 1 && arteDeCantos(m, arte)) {
      const vai = m.W / (2 * r) - m.W / 2, ma = arte.width / 2;   // quanto cada lado anda até o canto da foto
      x.drawImage(arte, 0, 0, ma, arte.height, -vai, sub, m.W / 2, m.H);
      x.drawImage(arte, ma, 0, ma, arte.height, m.W / 2 + vai, sub, m.W / 2, m.H);
    }
    else if (m.rodape && (r < 1 || sub < 0)) x.drawImage(artePronta(m, arte, r < 1), 0, sub, m.W, m.H * (1 + FAIXA));
    else x.drawImage(arte, 0, sub, m.W, m.H);
  }
  const caixas = [];
  for (const c of camposArrumados(m)) {
    if (c.oculto || c.opcoes || !campoAtivo(m, c)) continue;
    const cx = desenharCampo(x, m, c, valorCampo(m, c, foto));
    if (cx) caixas.push(cx);
  }
  x.restore();
  caixas.r = r;
  return caixas;
}

// marca d'água GradHub: logo + nome repetidos na diagonal, por cima da página inteira (prévia e arquivo final)
async function marcaDagua(x, m, topo = 0) {
  m = { W: m.W, H: m.H - topo };
  const logo = await imagem("icones/i128.png").catch(() => null);
  const t = Math.round(Math.min(m.W, m.H) * 0.06);          // altura da letra
  const passoX = t * 9, passoY = t * 4.5, diag = Math.hypot(m.W, m.H);
  x.save();
  x.translate(m.W / 2, topo + m.H / 2);
  x.rotate(-30 * Math.PI / 180);
  x.font = `700 ${t}px "Segoe UI", Arial, sans-serif`;
  x.textBaseline = "middle";
  x.lineJoin = "round";
  for (let lin = 0, y = -diag / 2; y <= diag / 2; y += passoY, lin++) {
    for (let px = -diag / 2 + (lin % 2) * passoX / 2; px <= diag / 2; px += passoX) {
      if (logo) { x.globalAlpha = 0.22; x.drawImage(logo, px, y - t * 0.6, t * 1.2, t * 1.2); }
      x.globalAlpha = 0.28;
      x.lineWidth = t * 0.08; x.strokeStyle = "#0B2545"; x.strokeText("GradHub", px + t * 1.4, y);
      x.fillStyle = "#ffffff"; x.fillText("GradHub", px + t * 1.4, y);
    }
  }
  x.restore();
}

// JPEG com 300 dpi gravado no cabeçalho (o navegador grava "sem dpi")
async function jpeg300(tela) {
  const blob = await new Promise((ok) => tela.toBlob(ok, "image/jpeg", 0.95));
  const b = new Uint8Array(await blob.arrayBuffer());
  if (b[2] === 0xff && b[3] === 0xe0 && String.fromCharCode(b[6], b[7], b[8], b[9]) === "JFIF") {
    b[13] = 1; b[14] = 300 >> 8; b[15] = 300 & 255; b[16] = 300 >> 8; b[17] = 300 & 255;
  }
  return new Blob([b], { type: "image/jpeg" });
}
const limpar = (s) => (s || "").replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim().replace(/^\.+/, "") || "foto";
async function salvar(blob, caminho) {
  const url = URL.createObjectURL(blob);
  try {
    if (globalThis.chrome && chrome.downloads) {
      await chrome.downloads.download({ url, filename: caminho, conflictAction: "uniquify", saveAs: false });
      await new Promise((r) => setTimeout(r, 150));
    } else {
      const a = document.createElement("a"); a.href = url; a.download = caminho.split("/").pop(); a.click();
      await new Promise((r) => setTimeout(r, 300));
    }
  } finally { setTimeout(() => URL.revokeObjectURL(url), 600000); }
}


// baixa os ZIPs (normalmente um só). Devolve os nomes dos arquivos.
async function baixarZips(zip, pasta) {
  const partes = zip.fechar(), nomes = [];
  for (let i = 0; i < partes.length; i++) {
    const nome = partes.length > 1 ? `${pasta} - parte ${i + 1}.zip` : `${pasta}.zip`;
    await salvar(partes[i], nome); nomes.push(nome);
  }
  return nomes;
}

/* ---------- prévia ---------- */
const tela = $("#previa");
let vista = null; // { m, escala, y0, caixas }
const bmpCache = { foto: null, img: null };
async function bitmapDe(f) {
  if (bmpCache.foto !== f) {
    if (bmpCache.img) bmpCache.img.close();
    bmpCache.foto = f; bmpCache.img = null;
    const img = await createImageBitmap(f.arquivo, { imageOrientation: "from-image" });
    if (bmpCache.foto !== f) { img.close(); return null; }
    bmpCache.img = img;
  }
  return bmpCache.img;
}
const modeloDaPrevia = () => { const ms = escolhidos(); return ms.find((m) => m.id === cfg.previaModelo) || ms[0]; };
function montarSeletor() {
  const ms = escolhidos(), m = modeloDaPrevia();
  $("#previa-modelo").innerHTML = ms.map((x) => `<option value="${x.id}" ${m && x.id === m.id ? "selected" : ""}>${esc(x.nome)}</option>`).join("");
}
$("#previa-modelo").onchange = (e) => { cfg.previaModelo = e.target.value; guardar(); pedirPrevia(); };
$("#inteira").onchange = () => pedirPrevia();
// subir / descer o rodapé (arte + textos juntos), vale para todas as fotos do modelo
function mudarAltura(v) {
  const m = modeloDaPrevia(); if (!m || !m.rodape) return;
  v = Math.max(-10, Math.min(40, Math.round(v * 10) / 10));
  cfg.subir[m.id] = -v / 100; $("#altura").value = v; guardar(); pedirPrevia();
}
$("#altura").oninput = (e) => mudarAltura(+e.target.value);
$("#subir").onclick = () => mudarAltura(+$("#altura").value + 0.5);
$("#descer").onclick = () => mudarAltura(+$("#altura").value - 0.5);
$("#altura-zero").onclick = () => mudarAltura(0);

let pedido = false, guia = null;
function pedirPrevia() { if (!pedido) { pedido = true; requestAnimationFrame(() => { pedido = false; desenharPrevia(); }); } }
async function desenharPrevia() {
  const m = modeloDaPrevia(), f = fotos[atual];
  $("#previa-cartao").hidden = !(m && f);
  if (!m || !f) return;
  const lote = campoLote(m);
  $("#nome-atual").disabled = !lote;
  $("#nome-atual").placeholder = lote ? "Digite o nome e aperte Enter para ir à próxima foto" : "Este modelo não tem nome do aluno";
  $("#inteira-caixa").hidden = !m.rodape;
  $("#altura-caixa").hidden = !m.rodape;
  $("#dica-foto").hidden = noTamanhoDaFoto(m); $("#dica-rodape").hidden = !noTamanhoDaFoto(m);
  if (m.rodape) { const v = Math.round(-subidaDe(m) * 1000) / 10; $("#altura").value = v; $("#altura-valor").textContent = v > 0 ? `subiu ${v}%` : v < 0 ? `desceu ${-v}%` : "no lugar"; }
  const img = await bitmapDe(f);
  if (!img || fotos[atual] !== f) return;
  // nos rodapés a prévia mostra a parte de baixo, maior
  const topoTextos = Math.min(...m.campos.filter((c) => !c.opcoes).map((c) => c.y * m.H)) + subidaDe(m) * m.H;
  const topo = topoDe(m, img.width, img.height);
  const red = reducaoDe(m, topo);
  const y0 = m.rodape && !$("#inteira").checked ? Math.max(topo, Math.round(m.H + (topoTextos - m.H * 0.12 - m.H) * red)) : topo;
  const escala = Math.min(1000 / m.W, 760 / (m.H - y0), 1);
  const caixas = await montar(m, f, tela, { escala, y0, img });
  vista = { m, escala, y0, caixas, r: caixas.r || 1 };
  if (guia) {
    const x = tela.getContext("2d");
    x.save(); x.setTransform(escala, 0, 0, escala, 0, -y0 * escala);
    if (vista.r < 1) naReducao(x, m, vista.r);
    x.strokeStyle = "rgba(255,60,160,.9)"; x.lineWidth = 2 / escala; x.setLineDash([10 / escala, 8 / escala]);
    x.beginPath(); x.moveTo(guia.x, guia.y0); x.lineTo(guia.x, guia.y1); x.stroke(); x.restore();
  }
}
function irPara(i, rolar) {
  if (!fotos.length) return;
  atual = clamp(i, 0, fotos.length - 1);
  $("#contador").textContent = `Foto ${atual + 1} de ${fotos.length}`;
  $("#nome-atual").value = fotos[atual].nome;
  fotos.forEach((f, k) => f.el.classList.toggle("atual", k === atual));
  pedirPrevia();
  if (rolar) { $("#previa-cartao").scrollIntoView({ behavior: "smooth", block: "start" }); $("#nome-atual").focus(); }
}
$("#anterior").onclick = () => irPara(atual - 1);
$("#proxima").onclick = () => irPara(atual + 1);
$("#nome-atual").addEventListener("input", (e) => {
  const f = fotos[atual]; if (!f) return;
  f.nome = e.target.value; f.el.querySelector("input").value = f.nome; pedirPrevia();
});
$("#nome-atual").addEventListener("keydown", (e) => {
  if (e.key !== "Enter") return;
  e.preventDefault();
  if (atual < fotos.length - 1) { irPara(atual + 1); $("#nome-atual").select(); } else $("#diagramar").focus();
});
$("#nome-atual").addEventListener("focus", (e) => e.target.select());
$("#centralizar").onclick = () => {
  const m = modeloDaPrevia(); if (!m) return;
  for (const k of Object.keys(cfg.pos)) if (k.startsWith(m.id + "|")) delete cfg.pos[k];
  guardar(); pedirPrevia();
};

// arrastar os textos na prévia
function pontoNaPagina(e) {
  const r = tela.getBoundingClientRect();
  const px = (e.clientX - r.left) / r.width * tela.width / vista.escala, py = (e.clientY - r.top) / r.height * tela.height / vista.escala + vista.y0;
  // rodapé reduzido (foto deitada): devolve o ponto nas medidas do rodapé, onde estão os textos
  const k = vista.r || 1, m = vista.m;
  return { x: m.W / 2 + (px - m.W / 2) / k, y: m.H + (py - m.H) / k };
}
function textoEm(p) {
  if (!vista) return null;
  const folga = 10 / vista.escala;
  return [...vista.caixas].reverse().find((b) => !b.rot && p.x > b.x0 - folga && p.x < b.x1 + folga && p.y > b.y0 - folga && p.y < b.y1 + folga);
}
// a foto do aluno (1ª janela) está debaixo do ponto? considera o giro da janela
function naFoto(p) {
  const m = vista.m, j = m.janelas[0];
  if (!j || noTamanhoDaFoto(m)) return false;   // rodapé: a foto sai inteira, no tamanho dela, não há o que enquadrar
  const cx = (j.x + j.w / 2) * m.W, cy = (j.y + j.h / 2) * m.H, t = -(j.r || 0) * Math.PI / 180;
  const dx = p.x - cx, dy = p.y - cy;
  return Math.abs(dx * Math.cos(t) - dy * Math.sin(t)) <= j.w * m.W / 2 && Math.abs(dx * Math.sin(t) + dy * Math.cos(t)) <= j.h * m.H / 2;
}
let arrasto = null, arrastoFoto = null;
tela.addEventListener("pointerdown", (e) => {
  if (!vista) return;
  const p = pontoNaPagina(e), b = textoEm(p);
  if (!b) {
    // fora dos textos: arrastar mexe na foto (enquadramento)
    const f = fotos[atual];
    if (!f || !naFoto(p)) return;
    arrastoFoto = { ini: p, aj0: { ...ajusteDe(f, vista.m) }, f, m: vista.m };
    tela.setPointerCapture(e.pointerId); tela.style.cursor = "move";
    return;
  }
  const c = vista.m.campos.find((x) => x.chave === b.chave), pos = posDe(vista.m, c);
  arrasto = { c, ini: p, dx: pos.dx, dy: pos.dy, centroBase: b.centro - pos.dx * vista.m.W, alinh: c.alinh };
  tela.setPointerCapture(e.pointerId); tela.style.cursor = "grabbing";
});
tela.addEventListener("pointermove", (e) => {
  if (!vista) return;
  const p = pontoNaPagina(e);
  if (arrastoFoto) {
    const { m, f, aj0, ini } = arrastoFoto, j = m.janelas[0], t = -(j.r || 0) * Math.PI / 180;
    const dx = p.x - ini.x, dy = p.y - ini.y;
    const lx = dx * Math.cos(t) - dy * Math.sin(t), ly = dx * Math.sin(t) + dy * Math.cos(t);
    const img = bmpCache.foto === f && bmpCache.img;
    if (!img) return;
    const md = medidasFoto(m, j, img.width, img.height, aj0);
    (f.aj ||= {})[m.id] = { ...aj0, ox: md.sx > 0.5 ? clamp(aj0.ox + lx / md.sx, -1, 1) : 0, oy: md.sy > 0.5 ? clamp(aj0.oy + ly / md.sy, -1, 1) : 0 };
    pedirPrevia();
    return;
  }
  if (!arrasto) { tela.style.cursor = textoEm(p) ? "grab" : naFoto(p) ? "move" : "default"; return; }
  const m = vista.m, W = m.W, H = m.H;
  let dx = arrasto.dx + (p.x - arrasto.ini.x) / W;
  const dy = arrasto.dy + (p.y - arrasto.ini.y) / H;
  // texto centralizado: gruda no centro original da caixa quando passa perto
  guia = null;
  if (arrasto.alinh === "center") {
    const centro = arrasto.centroBase + dx * W;
    if (Math.abs(centro - arrasto.centroBase) < 14 / vista.escala) {
      dx = 0;
      guia = { x: arrasto.centroBase, y0: (arrasto.c.y + dy) * H - 40, y1: (arrasto.c.y + arrasto.c.h + dy) * H + 40 };
    }
  }
  cfg.pos[m.id + "|" + arrasto.c.chave] = { dx, dy };
  pedirPrevia();
});
// rodinha do mouse em cima da foto: zoom (a foto nunca fica menor que inteira na janela)
tela.addEventListener("wheel", (e) => {
  if (!vista) return;
  const p = pontoNaPagina(e), f = fotos[atual];
  if (!f || textoEm(p) || !naFoto(p)) return;
  e.preventDefault();
  const aj = ajusteDe(f, vista.m);
  (f.aj ||= {})[vista.m.id] = { ...aj, z: clamp(aj.z * (e.deltaY < 0 ? 1.08 : 1 / 1.08), 1, 8) };
  pedirPrevia();
}, { passive: false });
$("#foto-centro").onclick = () => { const f = fotos[atual], m = modeloDaPrevia(); if (f && m && f.aj) { delete f.aj[m.id]; pedirPrevia(); } };
const soltarTexto = () => {
  if (arrastoFoto) { arrastoFoto = null; tela.style.cursor = "move"; pedirPrevia(); return; }
  if (arrasto) { arrasto = null; guia = null; tela.style.cursor = "grab"; guardar(); pedirPrevia(); } };
tela.addEventListener("pointerup", soltarTexto);
tela.addEventListener("pointercancel", soltarTexto);

/* ---------- botão ---------- */
function atualizar() {
  const n = fotos.length, ms = escolhidos().length;
  $("#diagramar").disabled = !n || !ms || ocupado;
  $("#diagramar").textContent = n && ms ? `Diagramar ${n * ms} foto${n * ms > 1 ? "s" : ""}` : "Diagramar";
  const semNome = fotos.filter((f) => !f.nome.trim()).length;
  if (!ocupado) $("#status").textContent = !n ? "" : !ms ? "Escolha pelo menos um modelo." : `${n} foto${n > 1 ? "s" : ""} na lista` + (semNome ? ` (${semNome} ainda sem nome).` : ".");
  montarSeletor();
  if (n) irPara(atual); else $("#previa-cartao").hidden = true;
}

$("#diagramar").onclick = async () => {
  if (await testeVencido(true)) return;
  const ms = escolhidos(), lista = fotos.slice(), total = lista.length * ms.length, pasta = limpar(cfg.saida);
  const semNome = ms.some(campoLote) ? lista.filter((f) => !f.nome.trim()).length : 0;
  if (semNome && !confirm(`${semNome} foto${semNome > 1 ? "s estão" : " está"} sem nome do aluno. Diagramar assim mesmo?`)) return;
  ocupado = true; atualizar();
  const barra = $("#progresso"); barra.hidden = false; barra.firstElementChild.style.width = "0";
  const t = document.createElement("canvas");
  let feitas = 0, erros = 0;
  const zip = new Zip();
  for (const f of lista) {
    for (const m of ms) {
      $("#status").textContent = `Diagramando ${feitas + 1} de ${total}: ${f.nome || f.arquivo.name}`;
      try {
        await montar(m, f, t);
        const nomeArq = campoLote(m) && f.nome.trim() ? f.nome : f.arquivo.name.replace(/\.[^.]+$/, "");
        await zip.adicionar(`${pasta}/${limpar(m.nome)}/${limpar(nomeArq)}.jpg`, await jpeg300(t));
      } catch (e) { erros++; console.error(f.arquivo.name, e); }
      feitas++; barra.firstElementChild.style.width = `${(feitas / total) * 100}%`;
    }
    f.el.classList.add("feito");
  }
  t.width = t.height = 0;
  $("#status").textContent = "Juntando tudo num arquivo ZIP...";
  const arquivos = zip.vazio ? [] : await baixarZips(zip, pasta);
  ocupado = false; atualizar();
  const ok = total - erros;
  $("#status").textContent = `Pronto: ${ok} foto${ok === 1 ? "" : "s"} no arquivo Downloads › ${arquivos.join(", ") || "(nenhum)"}` + (erros ? ` (${erros} com erro)` : "") + ". Clique com o botão direito no ZIP e escolha \"Extrair tudo\".";
};

/* ---------- teste grátis de 48 horas ----------
   Conta a partir da primeira vez que a extensão é aberta neste computador. O começo fica guardado no Chrome
   (chrome.storage, que não some ao limpar o histórico) e também na página. Vale sempre a data mais antiga. */
const TESTE_HORAS = 48, CHAVE_TESTE = "gh-diag-teste-inicio";
const guardaChrome = typeof chrome !== "undefined" && chrome.storage && chrome.storage.local ? chrome.storage.local : null;
async function inicioDoTeste() {
  let a = 0, b = 0;
  try { a = Number(localStorage.getItem(CHAVE_TESTE)) || 0; } catch {}
  if (guardaChrome) try { b = Number((await guardaChrome.get(CHAVE_TESTE))[CHAVE_TESTE]) || 0; } catch {}
  const ini = Math.min(a || Infinity, b || Infinity, Date.now());
  if (ini !== a) try { localStorage.setItem(CHAVE_TESTE, String(ini)); } catch {}
  if (guardaChrome && ini !== b) try { await guardaChrome.set({ [CHAVE_TESTE]: ini }); } catch {}
  return ini;
}
/* ---------- trava à distância ----------
   A lista de liberação fica num arquivo público no GitHub: { "clientes": { "<código>": "liberado" | "teste" | "bloqueado" } }.
   liberado = usa sem limite · teste = vale o teste grátis de 48 horas · bloqueado (ou código fora da lista) = trava.
   Sem internet, vale a última resposta por até 24 horas. */
const LISTA_URL = "https://raw.githubusercontent.com/daviregencia/gradhub-liberacao/main/extensoes.json";
const CHAVE_LIB = "gh-diag-liberacao", SEM_INTERNET_HORAS = 24;
let ultimaConsulta = 0;
async function lerGuardado() {
  let a = null, b = null;
  try { a = JSON.parse(localStorage.getItem(CHAVE_LIB) || "null"); } catch {}
  if (guardaChrome) try { b = (await guardaChrome.get(CHAVE_LIB))[CHAVE_LIB] || null; } catch {}
  return [a, b].filter((x) => x && x.em <= Date.now()).sort((x, y) => y.em - x.em)[0] || null;
}
async function guardar_lib(r) {
  try { localStorage.setItem(CHAVE_LIB, JSON.stringify(r)); } catch {}
  if (guardaChrome) try { await guardaChrome.set({ [CHAVE_LIB]: r }); } catch {}
}
async function situacao(forcar) {
  if (forcar || Date.now() - ultimaConsulta > 10 * 60000) {
    ultimaConsulta = Date.now();
    try {
      const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 10000);
      const r = await fetch(LISTA_URL + "?t=" + Date.now(), { cache: "no-store", signal: ctl.signal });
      clearTimeout(t);
      if (r.ok) {
        const lista = await r.json();
        // "ate 2026-12-16 11:00" = teste até esse horário (horário de Brasília)
        const estado = String((lista.clientes || {})[CODIGO_CLIENTE] || "bloqueado").toLowerCase().trim();
        await guardar_lib({ estado, em: Date.now() });
      }
    } catch {}
  }
  const g = await lerGuardado();
  if (!g) return "sem-internet";
  if (Date.now() - g.em > SEM_INTERNET_HORAS * 3600000) return "sem-internet";
  return g.estado;
}
function mostrarTrava(titulo, linhas) {
  let d = $("#teste-fim");
  if (!d) { d = document.createElement("div"); d.id = "teste-fim"; document.body.append(d); }
  d.innerHTML = `<div><img src="icones/i128.png" alt=""><h2>${titulo}</h2>${linhas.map((l) => `<p>${l}</p>`).join("")}</div>`;
  document.querySelector("main").inert = true;
}
function tirarTrava() {
  const d = $("#teste-fim"); if (d) d.remove();
  document.querySelector("main").inert = false;
}
async function testeVencido(forcar) {
  const aviso = $("#teste-aviso");
  const est = await situacao(forcar);
  if (est === "liberado") { aviso.textContent = ""; aviso.hidden = true; tirarTrava(); return false; }
  aviso.hidden = false;
  if (est === "sem-internet") {
    aviso.textContent = "Sem conexão";
    mostrarTrava("Conecte à internet", ["O GradHub Diagramação precisa de internet para conferir a liberação.", "Conecte o computador e aguarde alguns segundos."]);
    return true;
  }
  const ate = /^at[eé]\s+(\d{4}-\d{2}-\d{2})[ t](\d{1,2}):(\d{2})$/.exec(est);
  if (ate) {
    const fim = Date.parse(`${ate[1]}T${ate[2].padStart(2, "0")}:${ate[3]}:00-03:00`);
    const resta = fim - Date.now();
    if (resta > 0) {
      const h = Math.floor(resta / 3600000), min = Math.floor((resta % 3600000) / 60000);
      const dias = Math.floor(resta / 86400000), [, mes, dia] = ate[1].split("-");
      aviso.textContent = dias >= 1
        ? `Liberado até ${dia}/${mes} (falta${dias === 1 ? "" : "m"} ${dias} dia${dias === 1 ? "" : "s"})`
        : `Teste grátis até ${ate[2].padStart(2, "0")}h${ate[3] === "00" ? "" : ate[3]} (falta${h === 1 || (!h && min === 1) ? "" : "m"} ${h ? `${h} h ${min} min` : `${Math.max(1, min)} min`})`;
      tirarTrava(); return false;
    }
    aviso.textContent = "Teste grátis expirado";
    mostrarTrava("Teste grátis expirado", ["O período de teste do GradHub Diagramação terminou.", "Para continuar usando, fale com o GradHub."]);
    return true;
  }
  if (est !== "teste") {
    aviso.textContent = "Acesso bloqueado";
    mostrarTrava("Acesso bloqueado", ["O uso do GradHub Diagramação foi bloqueado.", "Para continuar usando, fale com o GradHub."]);
    return true;
  }
  const resta = (await inicioDoTeste()) + TESTE_HORAS * 3600000 - Date.now();
  if (resta > 0) {
    const h = Math.floor(resta / 3600000), min = Math.floor((resta % 3600000) / 60000);
    aviso.textContent = `Teste grátis: falta${h === 1 || (!h && min === 1) ? "" : "m"} ${h ? `${h} h` : `${Math.max(1, min)} min`}`;
    tirarTrava(); return false;
  }
  aviso.textContent = "Teste grátis expirado";
  mostrarTrava("Teste grátis expirado", ["As 48 horas de teste do GradHub Diagramação terminaram.", "Para continuar usando, fale com o GradHub."]);
  return true;
}
testeVencido(true);
setInterval(testeVencido, 60000);

montarCampos();
atualizar();
