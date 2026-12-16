/* ZIP simples (sem compressão — JPEG já é comprimido), feito aqui mesmo, sem biblioteca.
   Junta todas as fotos num arquivo só, para o Chrome baixar UMA vez (e não abrir
   "Salvar como" para cada foto). Passando de ~1,8 GB, começa um ZIP novo (parte 2, 3...). */
const ZIP_LIMITE = 1800 * 1024 * 1024;
const CRC_TAB = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
function crc32(b) { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC_TAB[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

class Zip {
  constructor() { this.partes = []; this.nomes = new Set(); this.novaParte(); }
  novaParte() { this.atual = { pedacos: [], entradas: [], tam: 0 }; this.partes.push(this.atual); }
  nomeUnico(caminho) {
    let n = caminho, i = 2;
    while (this.nomes.has(n.toLowerCase())) n = caminho.replace(/(\.[^./]+)?$/, (ext) => ` (${i})${ext || ""}`), i++;
    this.nomes.add(n.toLowerCase());
    return n;
  }
  async adicionar(caminho, blob) {
    const dados = new Uint8Array(await blob.arrayBuffer());
    if (this.atual.tam && this.atual.tam + dados.length > ZIP_LIMITE) this.novaParte();
    const p = this.atual, nome = new TextEncoder().encode(this.nomeUnico(caminho)), crc = crc32(dados);
    const d = new Date(), hora = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    const data = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    const cab = new DataView(new ArrayBuffer(30));
    cab.setUint32(0, 0x04034b50, true); cab.setUint16(4, 20, true); cab.setUint16(6, 0x0800, true); cab.setUint16(8, 0, true);
    cab.setUint16(10, hora, true); cab.setUint16(12, data, true); cab.setUint32(14, crc, true);
    cab.setUint32(18, dados.length, true); cab.setUint32(22, dados.length, true); cab.setUint16(26, nome.length, true); cab.setUint16(28, 0, true);
    p.entradas.push({ nome, crc, tam: dados.length, pos: p.tam, hora, data });
    p.pedacos.push(cab.buffer, nome, new Blob([dados]));
    p.tam += 30 + nome.length + dados.length;
  }
  get vazio() { return !this.partes.some((p) => p.entradas.length); }
  fechar() {
    return this.partes.filter((p) => p.entradas.length).map((p) => {
      const central = []; let tamCentral = 0;
      for (const e of p.entradas) {
        const c = new DataView(new ArrayBuffer(46));
        c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true);
        c.setUint16(12, e.hora, true); c.setUint16(14, e.data, true); c.setUint32(16, e.crc, true);
        c.setUint32(20, e.tam, true); c.setUint32(24, e.tam, true); c.setUint16(28, e.nome.length, true);
        c.setUint32(42, e.pos, true);
        central.push(c.buffer, e.nome); tamCentral += 46 + e.nome.length;
      }
      const fim = new DataView(new ArrayBuffer(22));
      fim.setUint32(0, 0x06054b50, true); fim.setUint16(8, p.entradas.length, true); fim.setUint16(10, p.entradas.length, true);
      fim.setUint32(12, tamCentral, true); fim.setUint32(16, p.tam, true);
      return new Blob([...p.pedacos, ...central, fim.buffer], { type: "application/zip" });
    });
  }
}
