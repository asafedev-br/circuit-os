/* Simulador VHDL (subconjunto didático) para o navegador.
   Lexer, parser, elaboração e motor de eventos com ciclos delta.
   Portado da Bancada DE0 (mesmo autor). Tipos em motor.d.ts. */

class VErr extends Error {
  constructor(msg, line, file) { super(msg); this.line = line; this.file = file; }
}

const RESERVED = new Set(('abs access after alias all and architecture array assert attribute begin block body buffer bus case component configuration constant disconnect downto else elsif end entity exit file for function generate generic group guarded if impure in inertial inout is label library linkage literal loop map mod nand new next nor not null of on open or others out package port postponed procedure process pure range record register reject rem report return rol ror select severity signal shared sla sll sra srl subtype then to transport type unaffected units until use variable wait when while with xnor xor').split(' '));
const UNITS = { fs: 1, ps: 1e3, ns: 1e6, us: 1e9, ms: 1e12, sec: 1e15 };

/* ======================= LEXER ======================= */
function lex(src, file) {
  const toks = []; let i = 0, line = 1; const n = src.length;
  while (i < n) {
    const c = src[i];
    if (c === '\n') { line++; i++; continue; }
    if (c === ' ' || c === '\t' || c === '\r' || c === '\f' || c === ' ') { i++; continue; }
    if (c === '-' && src[i + 1] === '-') { while (i < n && src[i] !== '\n') i++; continue; }
    if (/[A-Za-z]/.test(c)) {
      let j = i; while (j < n && /[A-Za-z0-9_]/.test(src[j])) j++;
      const raw = src.slice(i, j);
      if (/^[xXbBoO]$/.test(raw) && src[j] === '"') {
        let k = j + 1; while (k < n && src[k] !== '"') k++;
        toks.push({ t: 'bitstr', base: raw.toLowerCase(), v: src.slice(j + 1, k).replace(/_/g, ''), line, file }); i = k + 1; continue;
      }
      toks.push({ t: 'id', v: raw.toLowerCase(), raw, line, file }); i = j; continue;
    }
    if (/[0-9]/.test(c)) {
      let j = i; while (j < n && /[0-9_]/.test(src[j])) j++;
      let real = false;
      if (src[j] === '.' && /[0-9]/.test(src[j + 1])) { real = true; j++; while (j < n && /[0-9_]/.test(src[j])) j++; }
      if (/[eE]/.test(src[j] || '') && /[0-9+]/.test(src[j + 1] || '')) { j++; if (src[j] === '+') j++; while (j < n && /[0-9]/.test(src[j])) j++; }
      toks.push({ t: 'num', v: Number(src.slice(i, j).replace(/_/g, '')), real, line, file }); i = j; continue;
    }
    if (c === '"') {
      let j = i + 1;
      while (j < n && src[j] !== '"') { if (src[j] === '\n') throw new VErr('um texto entre aspas duplas não foi fechado.', line, file); j++; }
      toks.push({ t: 'str', v: src.slice(i + 1, j), line, file }); i = j + 1; continue;
    }
    if (c === "'") {
      const prev = toks[toks.length - 1];
      const attr = prev && ((prev.t === 'id' && !RESERVED.has(prev.v)) || (prev.t === 'op' && prev.v === ')'));
      if (!attr && src[i + 2] === "'") { toks.push({ t: 'chr', v: src[i + 1], line, file }); i += 3; continue; }
      if (!attr) throw new VErr("aspas simples sozinhas. Um bit se escreve assim: '1'", line, file);
      toks.push({ t: 'op', v: "'", line, file }); i++; continue;
    }
    const two = src.substr(i, 2);
    if (['<=', ':=', '=>', '/=', '>=', '**'].includes(two)) { toks.push({ t: 'op', v: two, line, file }); i += 2; continue; }
    if ('();:,.&+-*/=<>|'.includes(c)) { toks.push({ t: 'op', v: c, line, file }); i++; continue; }
    if (c === '[' || c === ']') throw new VErr('VHDL usa parênteses ( ) para índice, não colchetes [ ].', line, file);
    if (c === '{' || c === '}') throw new VErr('VHDL não usa chaves { }. Blocos abrem com "begin" ou "then" e fecham com "end".', line, file);
    if (c === '!' ) throw new VErr('em VHDL "diferente" se escreve /= e "não" se escreve not.', line, file);
    throw new VErr('caractere inesperado "' + c + '".', line, file);
  }
  toks.push({ t: 'eof', v: '<fim do arquivo>', line, file });
  return toks;
}

/* ======================= PARSER ======================= */
function Parser(toks) { this.k = toks; this.i = 0; }
const P = Parser.prototype;
P.peek = function (o) { return this.k[this.i + (o || 0)]; };
P.next = function () { return this.k[this.i++]; };
P.is = function (v, o) { const t = this.peek(o); return t && (t.t === 'id' || t.t === 'op') && t.v === v; };
P.accept = function (v) { if (this.is(v)) { return this.next(); } return null; };
P.show = function (t) { return t.t === 'eof' ? 'o fim do arquivo' : '"' + (t.raw || (t.t === 'chr' ? "'" + t.v + "'" : t.t === 'str' ? '"' + t.v + '"' : t.v)) + '"'; };
P.fail = function (msg, t) { t = t || this.peek(); throw new VErr(msg, t.line, t.file); };
P.expect = function (v, ctx) {
  if (this.is(v)) return this.next();
  const t = this.peek(), prev = this.k[this.i - 1];
  if (v === ';' && prev) throw new VErr('faltou ponto e vírgula ";" no fim desta linha' + (ctx ? ' (' + ctx + ')' : '') + '.', prev.line, prev.file);
  this.fail('esperava "' + v + '"' + (ctx ? ' ' + ctx : '') + ', mas encontrei ' + this.show(t) + '.');
};
P.ident = function (ctx) {
  const t = this.peek();
  if (t.t !== 'id') this.fail('esperava um nome' + (ctx ? ' ' + ctx : '') + ', mas encontrei ' + this.show(t) + '.');
  if (RESERVED.has(t.v)) this.fail('"' + t.raw + '" é uma palavra reservada do VHDL e não pode ser usada como nome' + (ctx ? ' ' + ctx : '') + '.');
  return this.next();
};
P.endName = function (kind, name) {
  this.expect('end', 'para fechar ' + kind);
  if (this.is(kind.split(' ')[0])) this.next();
  if (this.peek().t === 'id' && this.peek().v !== ';' && !this.is(';')) {
    const t = this.peek();
    if (!RESERVED.has(t.v)) { this.next(); if (name && t.v !== name) throw new VErr('o "end" fecha "' + t.raw + '", mas o bloco aberto se chama "' + name + '".', t.line, t.file); }
  }
  this.expect(';', 'depois do end');
};

P.file = function () {
  const units = [];
  while (this.peek().t !== 'eof') {
    if (this.accept('library')) { this.ident(); while (this.accept(',')) this.ident(); this.expect(';', 'depois do library'); continue; }
    if (this.accept('use')) { const parts = [this.next().v]; while (this.accept('.')) parts.push(this.next().v); this.expect(';', 'depois do use'); units.push({ k: 'use', name: parts.join('.') }); continue; }
    if (this.is('entity')) { units.push(this.entity()); continue; }
    if (this.is('architecture')) { units.push(this.architecture()); continue; }
    if (this.is('package')) this.fail('package ainda não é suportado no simulador do site.');
    if (this.is('configuration')) this.fail('configuration ainda não é suportado no simulador do site.');
    this.fail('esperava "library", "use", "entity" ou "architecture", mas encontrei ' + this.show(this.peek()) + '.');
  }
  return units;
};

P.entity = function () {
  const t = this.expect('entity'); const nm = this.ident('para a entity');
  this.expect('is', 'depois do nome da entity');
  const e = { k: 'entity', name: nm.v, raw: nm.raw, line: t.line, generics: [], ports: [] };
  if (this.accept('generic')) { e.generics = this.ilist('generic'); this.expect(';', 'depois da lista generic'); }
  if (this.accept('port')) { e.ports = this.ilist('port'); this.expect(';', 'depois da lista de pinos (port)'); }
  while (this.is('attribute')) { while (!this.is(';')) this.next(); this.next(); }
  if (this.is('begin')) this.fail('a entity não tem "begin". O circuito vai dentro da architecture.');
  this.endName('entity', nm.v);
  return e;
};
P.ilist = function (kind) {
  this.expect('(', 'depois de ' + kind);
  const out = [];
  for (;;) {
    if (this.is(')')) { const prev = this.k[this.i - 1]; throw new VErr('o último item do ' + kind + ' não leva ponto e vírgula antes do ")".', prev.line, prev.file); }
    if (this.accept('signal') || this.accept('constant')) { /* opcional */ }
    const names = [this.ident('na lista ' + kind)]; while (this.accept(',')) names.push(this.ident());
    this.expect(':', 'depois do nome ' + names[0].raw);
    let mode = 'in';
    if (this.is('in') || this.is('out') || this.is('inout') || this.is('buffer')) mode = this.next().v;
    else if (kind === 'port') this.fail('faltou a direção do pino "' + names[0].raw + '": in ou out.');
    const type = this.subtype();
    let def = null; if (this.accept(':=')) def = this.expr();
    names.forEach(nm => out.push({ name: nm.v, raw: nm.raw, mode, type, def, line: nm.line }));
    if (this.accept(';')) continue;
    if (this.accept(')')) break;
    if (this.peek().t === 'id' && this.peek(1) && this.peek(1).v === ':') { const prev = this.k[this.i - 1]; throw new VErr('faltou ponto e vírgula ";" no fim desta linha (entre um pino e outro).', prev.line, prev.file); }
    this.fail('esperava ";" ou ")" na lista ' + kind + ', mas encontrei ' + this.show(this.peek()) + '.');
  }
  return out;
};
P.subtype = function () {
  const t = this.peek(); if (t.t !== 'id') this.fail('esperava um tipo (por exemplo std_logic), mas encontrei ' + this.show(t) + '.');
  this.next();
  let name = t.v; while (this.accept('.')) name = this.next().v;
  const st = { name, raw: t.raw, line: t.line };
  if (this.is('(')) { this.next(); st.range = this.range(); this.expect(')', 'para fechar o tamanho do vetor'); }
  else if (this.accept('range')) { st.range = this.range(); }
  return st;
};
P.range = function () {
  const save = this.i;
  const l = this.expr();
  if (this.is('to') || this.is('downto')) { const dir = this.next().v; const r = this.expr(); return { k: 'range', l, dir, r }; }
  if (l.k === 'attr' && (l.attr === 'range' || l.attr === 'reverse_range')) return { k: 'rattr', node: l };
  this.i = save; this.fail('esperava uma faixa como "7 downto 0" ou "0 to 15".');
};

P.architecture = function () {
  const t = this.expect('architecture'); const nm = this.ident('para a architecture');
  this.expect('of', 'depois do nome da architecture');
  const of = this.ident('da entity');
  this.expect('is', 'depois de "of ' + of.raw + '"');
  const decls = this.decls('architecture');
  this.expect('begin', 'para começar o circuito');
  const stmts = [];
  while (!this.is('end')) { if (this.peek().t === 'eof') this.fail('o arquivo acabou sem o "end architecture".'); stmts.push(this.concurrent()); }
  this.endName('architecture', nm.v);
  return { k: 'arch', name: nm.v, of: of.v, ofRaw: of.raw, decls, stmts, line: t.line };
};
P.decls = function (where) {
  const out = [];
  for (;;) {
    if (this.is('signal')) {
      if (where === 'process') this.fail('signal não pode ser declarado dentro de process. Declare na architecture, antes do begin, ou use variable.');
      out.push(this.objDecl('signal'));
    } else if (this.is('constant')) out.push(this.objDecl('constant'));
    else if (this.is('variable') || this.is('shared')) { if (where !== 'process') this.fail('variable só existe dentro de process. Na architecture use signal.'); this.accept('shared'); out.push(this.objDecl('variable')); }
    else if (this.is('type')) out.push(this.typeDecl());
    else if (this.is('subtype')) { const t = this.next(); const nm = this.ident(); this.expect('is'); const st = this.subtype(); this.expect(';'); out.push({ k: 'subtype', name: nm.v, raw: nm.raw, st, line: t.line }); }
    else if (this.is('component')) out.push(this.component());
    else if (this.is('function') || this.is('procedure') || this.is('impure') || this.is('pure')) this.fail('funções e procedures próprias ainda não são suportadas no simulador do site.');
    else if (this.is('attribute')) { while (!this.is(';')) this.next(); this.next(); }
    else if (this.is('alias')) this.fail('"' + this.peek().v + '" ainda não é suportado no simulador do site.');
    else break;
  }
  return out;
};
P.objDecl = function (kind) {
  const t = this.next(); const names = [this.ident('para o ' + kind)]; while (this.accept(',')) names.push(this.ident());
  this.expect(':', 'depois do nome do ' + kind);
  const st = this.subtype(); let init = null;
  if (this.accept(':=')) init = this.expr();
  else if (this.is('<=')) this.fail('o valor inicial de uma declaração usa ":=", não "<=".');
  this.expect(';', 'na declaração');
  if (kind === 'constant' && !init) throw new VErr('constant precisa de valor: constant NOME : tipo := valor;', t.line, t.file);
  return { k: kind, names: names.map(n => ({ name: n.v, raw: n.raw })), st, init, line: t.line };
};
P.typeDecl = function () {
  const t = this.next(); const nm = this.ident('para o tipo'); this.expect('is', 'depois do nome do tipo');
  if (this.accept('(')) {
    const lits = []; for (;;) { const l = this.peek(); if (l.t === 'chr') { this.next(); lits.push({ v: "'" + l.v, raw: "'" + l.v + "'" }); } else { const id = this.ident('na lista de estados'); lits.push({ v: id.v, raw: id.raw }); } if (this.accept(',')) continue; this.expect(')', 'para fechar a lista do tipo'); break; }
    this.expect(';', 'depois do tipo');
    return { k: 'type', name: nm.v, raw: nm.raw, def: { kind: 'enum', lits }, line: t.line };
  }
  if (this.accept('array')) {
    this.expect('('); let rg;
    if (this.peek().t === 'id' && this.is('range', 1)) { this.next(); this.next(); this.expect('<'); this.expect('>'); rg = null; }
    else rg = this.range();
    this.expect(')'); this.expect('of', 'em "array (...) of tipo"'); const el = this.subtype(); this.expect(';');
    return { k: 'type', name: nm.v, raw: nm.raw, def: { kind: 'array', range: rg, elem: el }, line: t.line };
  }
  if (this.accept('range')) { const rg = this.range(); this.expect(';'); return { k: 'type', name: nm.v, raw: nm.raw, def: { kind: 'intrange', range: rg }, line: t.line }; }
  this.fail('tipo não suportado. Use (A, B, C) para estados ou array (...) of tipo.');
};
P.component = function () {
  const t = this.expect('component'); const nm = this.ident('para o component'); this.accept('is');
  const c = { k: 'component', name: nm.v, raw: nm.raw, generics: [], ports: [], line: t.line };
  if (this.accept('generic')) { c.generics = this.ilist('generic'); this.expect(';', 'depois da lista generic do component'); }
  if (this.accept('port')) { c.ports = this.ilist('port'); this.expect(';', 'depois da lista de pinos do component'); }
  this.expect('end', 'para fechar o component'); this.expect('component', 'em "end component"');
  if (this.peek().t === 'id' && !RESERVED.has(this.peek().v)) this.next();
  this.expect(';', 'depois de end component');
  return c;
};

/* ---------- comandos concorrentes ---------- */
P.concurrent = function () {
  let label = null; const t0 = this.peek();
  if (t0.t === 'id' && this.is(':', 1) && !RESERVED.has(t0.v)) { label = this.next(); this.next(); }
  const t = this.peek();
  if (this.is('process')) return this.process(label);
  if (this.is('postponed')) { this.next(); return this.process(label); }
  if (this.is('assert')) { const a = this.assertStmt(); a.k = 'cassert'; return a; }
  if (this.is('with')) return this.selected(label);
  if (this.is('entity') || (label && t.t === 'id' && !RESERVED.has(t.v) && (this.is('port', 1) || this.is('generic', 1)))) return this.instance(label);
  if (this.is('component')) { this.next(); return this.instance(label); }
  if (this.is('for') || this.is('if') && label) this.fail('generate ainda não é suportado no simulador do site.');
  if (this.is('if') || this.is('case') || this.is('wait') || this.is('for') || this.is('while')) this.fail('"' + t.v + '" só pode ser usado dentro de um process.');
  if (t.t === 'id' && !RESERVED.has(t.v)) {
    const target = this.target();
    if (this.is(':=')) this.fail('":=" é para variable. Para signal use "<=".');
    this.expect('<=', 'na atribuição de sinal');
    const branches = []; let wave = this.waveform();
    while (this.accept('when')) { const cond = this.expr(); branches.push({ cond, wave }); if (this.accept('else')) { wave = this.waveform(); } else { wave = null; break; } }
    this.expect(';', 'no fim da atribuição');
    return { k: 'cassign', label, target, branches, last: wave, line: t.line };
  }
  this.fail('não entendi ' + this.show(t) + ' aqui. Depois do begin da architecture entram atribuições (y <= ...), process ou instâncias.');
};
P.target = function () {
  const nm = this.ident('do sinal');
  let tg = { k: 'name', name: nm.v, raw: nm.raw, line: nm.line };
  while (this.is('(')) { this.next(); const a = this.peekRangeOrExpr(); this.expect(')'); tg = { k: 'call', fn: tg, args: [a], line: nm.line }; }
  return tg;
};
P.peekRangeOrExpr = function () {
  const e = this.expr();
  if (this.is('to') || this.is('downto')) { const dir = this.next().v; const r = this.expr(); return { k: 'range', l: e, dir, r }; }
  return e;
};
P.waveform = function () {
  const els = [];
  if (this.accept('unaffected')) return els;
  this.accept('transport'); this.accept('inertial');
  for (;;) { const v = this.expr(); let after = null; if (this.accept('after')) after = this.expr(); els.push({ v, after }); if (this.is(',') ) { this.next(); continue; } break; }
  return els;
};
P.selected = function (label) {
  const t = this.expect('with'); const sel = this.expr(); this.expect('select', 'depois de "with ... "');
  const target = this.target(); this.expect('<=');
  const alts = [];
  for (;;) { const wave = this.waveform(); this.expect('when', 'em cada linha do with select'); const choices = this.choices(); alts.push({ wave, choices }); if (this.accept(',')) continue; this.expect(';', 'no fim do with select'); break; }
  return { k: 'cselect', label, sel, target, alts, line: t.line };
};
P.choices = function () {
  const out = [];
  for (;;) {
    if (this.accept('others')) out.push({ others: true });
    else { const e = this.expr(); if (this.is('to') || this.is('downto')) { const dir = this.next().v; out.push({ range: { l: e, dir, r: this.expr() } }); } else out.push({ e }); }
    if (this.accept('|')) continue; break;
  }
  return out;
};
P.instance = function (label) {
  const t = this.peek();
  if (!label) this.fail('uma instância precisa de rótulo: uut : nome port map (...);');
  let comp, direct = false;
  if (this.accept('entity')) { direct = true; let nm = this.next(); while (this.accept('.')) nm = this.next(); comp = nm; if (this.accept('(')) { this.ident(); this.expect(')'); } }
  else comp = this.ident('do componente');
  let gmap = [], pmap = [];
  if (this.accept('generic')) { this.expect('map', 'em "generic map"'); gmap = this.assocList('generic map'); }
  if (this.accept('port')) { this.expect('map', 'em "port map"'); pmap = this.assocList('port map'); }
  this.expect(';', 'no fim do port map');
  return { k: 'inst', label: label.v, labelRaw: label.raw, comp: comp.v, compRaw: comp.raw, direct, gmap, pmap, line: t.line };
};
P.assocList = function (what) {
  this.expect('(', 'depois de ' + what); const out = [];
  for (;;) {
    if (this.is(')')) { const prev = this.k[this.i - 1]; throw new VErr('o último item do ' + what + ' não leva vírgula antes do ")".', prev.line, prev.file); }
    let formal = null;
    if (this.peek().t === 'id' && this.is('=>', 1)) { formal = this.next(); this.next(); }
    let actual; if (this.accept('open')) actual = { k: 'open' }; else actual = this.expr();
    out.push({ formal: formal ? formal.v : null, formalRaw: formal ? formal.raw : null, actual, line: (formal || this.k[this.i - 1]).line });
    if (this.accept(',')) continue;
    if (this.is(';')) { const tt = this.peek(); throw new VErr('no ' + what + ' as ligações são separadas por vírgula ",", não por ponto e vírgula.', tt.line, tt.file); }
    this.expect(')', 'para fechar o ' + what); break;
  }
  return out;
};
P.process = function (label) {
  const t = this.expect('process'); let sens = null;
  if (this.accept('(')) { sens = []; if (this.accept('all')) sens = 'all'; else { do { sens.push(this.name()); } while (this.accept(',')); } this.expect(')', 'para fechar a lista de sensibilidade'); }
  this.accept('is');
  const decls = this.decls('process');
  this.expect('begin', 'no process');
  const body = this.seqList(['end']);
  this.expect('end', 'para fechar o process'); this.expect('process', 'em "end process"');
  if (this.peek().t === 'id' && !RESERVED.has(this.peek().v)) this.next();
  this.expect(';', 'depois de end process');
  return { k: 'process', label: label ? label.v : null, labelRaw: label ? label.raw : null, sens, decls, body, line: t.line };
};

/* ---------- comandos sequenciais ---------- */
P.seqList = function (stops) {
  const out = [];
  while (!stops.some(s => this.is(s))) { if (this.peek().t === 'eof') this.fail('o arquivo acabou no meio de um bloco. Faltou um "end"?'); out.push(this.seq()); }
  return out;
};
P.seq = function () {
  let label = null; const t0 = this.peek();
  if (t0.t === 'id' && this.is(':', 1) && !RESERVED.has(t0.v)) { label = this.next(); this.next(); }
  const t = this.peek();
  if (this.accept('if')) {
    const arms = []; let cond = this.expr(); this.expect('then', 'depois da condição do if');
    let body = this.seqList(['elsif', 'else', 'end']); arms.push({ cond, body });
    let els = null;
    for (;;) {
      if (this.accept('elsif')) { cond = this.expr(); this.expect('then', 'depois da condição do elsif'); body = this.seqList(['elsif', 'else', 'end']); arms.push({ cond, body }); continue; }
      if (this.accept('else')) { if (this.is('if')) this.fail('em VHDL "senão se" é uma palavra só: elsif.'); els = this.seqList(['end']); }
      break;
    }
    this.expect('end', 'para fechar o if'); this.expect('if', 'em "end if"'); this.expect(';', 'depois de end if');
    return { k: 'if', arms, els, line: t.line };
  }
  if (this.accept('case')) {
    const sel = this.expr(); this.expect('is', 'em "case ... is"'); const alts = [];
    while (this.accept('when')) { const choices = this.choices(); this.expect('=>', 'depois do when'); const body = this.seqList(['when', 'end']); alts.push({ choices, body }); }
    this.expect('end', 'para fechar o case'); this.expect('case', 'em "end case"'); this.expect(';', 'depois de end case');
    return { k: 'case', sel, alts, line: t.line };
  }
  if (this.is('for') || this.is('while') || this.is('loop')) {
    let kind = 'loop', v = null, rg = null, cond = null;
    if (this.accept('for')) { kind = 'for'; v = this.ident('da variável do for'); this.expect('in', 'em "for i in ..."'); rg = this.range(); }
    else if (this.accept('while')) { kind = 'while'; cond = this.expr(); }
    this.expect('loop'); const body = this.seqList(['end']); this.expect('end'); this.expect('loop', 'em "end loop"');
    if (this.peek().t === 'id' && !RESERVED.has(this.peek().v)) this.next();
    this.expect(';', 'depois de end loop');
    return { k: kind, v: v && v.v, rg, cond, body, label: label && label.v, line: t.line };
  }
  if (this.accept('wait')) {
    const w = { k: 'wait', on: null, until: null, dur: null, line: t.line };
    if (this.accept('on')) { w.on = []; do { w.on.push(this.name()); } while (this.accept(',')); }
    if (this.accept('until')) w.until = this.expr();
    if (this.accept('for')) w.dur = this.expr();
    this.expect(';', 'depois do wait'); return w;
  }
  if (this.is('assert')) return this.assertStmt();
  if (this.accept('report')) { const msg = this.expr(); let sev = 'note'; if (this.accept('severity')) sev = this.next().v; this.expect(';'); return { k: 'report', msg, sev, line: t.line }; }
  if (this.accept('null')) { this.expect(';'); return { k: 'null', line: t.line }; }
  if (this.accept('exit') || this.is('next')) {
    const kind = t.v === 'exit' ? 'exit' : (this.next(), 'next');
    if (this.peek().t === 'id' && !RESERVED.has(this.peek().v)) this.next();
    let cond = null; if (this.accept('when')) cond = this.expr(); this.expect(';'); return { k: kind, cond, line: t.line };
  }
  if (this.is('return')) this.fail('return só existe dentro de funções.');
  if (t.t === 'id' && !RESERVED.has(t.v)) {
    if (this.is('.', 1)) { let nm = this.next().v; while (this.accept('.')) nm += '.' + this.next().v; if (this.accept('(')) { this.expr(); while (this.accept(',')) this.expr(); this.expect(')'); } this.expect(';'); return { k: 'pcall', name: nm, line: t.line }; }
    if (['stop', 'finish'].includes(t.v) && this.is(';', 1)) { this.next(); this.next(); return { k: 'pcall', name: t.v, line: t.line }; }
    const target = this.target();
    if (this.accept(':=')) { const v = this.expr(); this.expect(';', 'no fim da atribuição'); return { k: 'vassign', target, v, line: t.line }; }
    if (this.is('=')) this.fail('para atribuir valor use "<=" (signal) ou ":=" (variable). O "=" sozinho é comparação.');
    this.expect('<=', 'na atribuição');
    const wave = this.waveform();
    if (this.is('when')) this.fail('"when ... else" dentro de process não existe no VHDL clássico. Use if/elsif/else.');
    this.expect(';', 'no fim da atribuição');
    return { k: 'sassign', target, wave, line: t.line };
  }
  if (this.is('begin')) this.fail('"begin" fora do lugar. Dentro do process só existe um begin.');
  if (this.is('when')) this.fail('encontrei "when" fora de um case. Provavelmente faltou fechar um if com "end if;" antes desta linha.');
  if (this.is('elsif') || this.is('else')) this.fail('"' + t.v + '" sem um if aberto. Confira se o if anterior já foi fechado com end if antes da hora.');
  if (this.is('then')) this.fail('"then" sem if. Talvez a condição tenha ficado na linha errada.');
  this.fail('não entendi ' + this.show(t) + ' dentro do process.');
};
P.assertStmt = function () {
  const t = this.expect('assert'); const cond = this.expr(); let msg = null, sev = 'error';
  if (this.accept('report')) msg = this.expr();
  if (this.accept('severity')) sev = this.next().v;
  this.expect(';', 'no fim do assert');
  return { k: 'assert', cond, msg, sev, line: t.line };
};

/* ---------- expressões ---------- */
const LOGIC = ['and', 'or', 'xor', 'nand', 'nor', 'xnor'];
P.expr = function () {
  let l = this.relation(); let op = null;
  while (this.peek().t === 'id' && LOGIC.includes(this.peek().v)) {
    const t = this.next();
    if (op && op !== t.v) throw new VErr('ao misturar "' + op + '" e "' + t.v + '" o VHDL exige parênteses, por exemplo (a ' + op + ' b) ' + t.v + ' c.', t.line, t.file);
    if (op && (op === 'nand' || op === 'nor')) throw new VErr('"' + op + '" não pode ser encadeado sem parênteses.', t.line, t.file);
    op = t.v; const r = this.relation(); l = { k: 'bin', op: t.v, l, r, line: t.line };
  }
  return l;
};
P.relation = function () {
  let l = this.shift();
  const t = this.peek();
  if (t.t === 'op' && ['=', '/=', '<', '<=', '>', '>='].includes(t.v)) { this.next(); const r = this.shift(); l = { k: 'bin', op: t.v, l, r, line: t.line }; }
  return l;
};
P.shift = function () {
  let l = this.simple();
  const t = this.peek();
  if (t.t === 'id' && ['sll', 'srl', 'sla', 'sra', 'rol', 'ror'].includes(t.v)) { this.next(); const r = this.simple(); l = { k: 'bin', op: t.v, l, r, line: t.line }; }
  return l;
};
P.simple = function () {
  let neg = null;
  if (this.is('+') || this.is('-')) neg = this.next().v;
  let l = this.term(); if (neg === '-') l = { k: 'un', op: 'neg', e: l, line: l.line };
  while (this.is('+') || this.is('-') || this.is('&')) { const t = this.next(); const r = this.term(); l = { k: 'bin', op: t.v, l, r, line: t.line }; }
  return l;
};
P.term = function () {
  let l = this.factor();
  while (this.is('*') || this.is('/') || this.is('mod') || this.is('rem')) { const t = this.next(); const r = this.factor(); l = { k: 'bin', op: t.v, l, r, line: t.line }; }
  return l;
};
P.factor = function () {
  if (this.is('not')) { const t = this.next(); return { k: 'un', op: 'not', e: this.primary(), line: t.line }; }
  if (this.is('abs')) { const t = this.next(); return { k: 'un', op: 'abs', e: this.primary(), line: t.line }; }
  let l = this.primary();
  if (this.is('**')) { const t = this.next(); l = { k: 'bin', op: '**', l, r: this.primary(), line: t.line }; }
  return l;
};
P.primary = function () {
  const t = this.peek();
  if (t.t === 'num') {
    this.next();
    if (this.peek().t === 'id' && UNITS[this.peek().v] !== undefined) { const u = this.next(); return { k: 'lit', v: { fs: t.v * UNITS[u.v] }, line: t.line }; }
    return { k: 'lit', v: t.v, line: t.line };
  }
  if (t.t === 'chr') { this.next(); return { k: 'lit', v: t.v, line: t.line }; }
  if (t.t === 'str') { this.next(); return { k: 'lit', v: { str: t.v }, line: t.line }; }
  if (t.t === 'bitstr') {
    this.next(); let bits = '';
    if (t.base === 'b') bits = t.v; else { const w = t.base === 'x' ? 4 : 3; for (const ch of t.v) { const n = parseInt(ch, t.base === 'x' ? 16 : 8); if (isNaN(n)) throw new VErr('dígito inválido "' + ch + '" no literal ' + t.base.toUpperCase() + '"..."', t.line, t.file); bits += n.toString(2).padStart(w, '0'); } }
    return { k: 'lit', v: { str: bits }, line: t.line };
  }
  if (this.is('(')) return this.parenOrAggregate();
  if (t.t === 'id') {
    if (t.v === 'true' || t.v === 'false') { this.next(); return { k: 'lit', v: t.v === 'true', line: t.line }; }
    if (t.v === 'now') { this.next(); return { k: 'now', line: t.line }; }
    if (RESERVED.has(t.v) && t.v !== 'range') this.fail('esperava um valor, mas encontrei a palavra reservada "' + t.raw + '".');
    return this.name();
  }
  if (t.t === 'eof') this.fail('o arquivo acabou no meio de uma expressão.');
  this.fail('esperava um valor, mas encontrei ' + this.show(t) + '.');
};
P.name = function () {
  const t = this.next();
  let n = { k: 'name', name: t.v, raw: t.raw, line: t.line };
  for (;;) {
    if (this.is('(')) {
      this.next(); const args = [];
      if (!this.is(')')) { do { if (this.peek().t === 'id' && this.is('=>', 1)) { this.next(); this.next(); } args.push(this.peekRangeOrExpr()); } while (this.accept(',')); }
      this.expect(')', 'para fechar o parêntese'); n = { k: 'call', fn: n, args, line: t.line }; continue;
    }
    if (this.is("'")) {
      this.next(); const a = this.next();
      if (a.t === 'op' && a.v === '(') { const e = this.expr(); this.expect(')'); n = { k: 'qual', type: n, e, line: t.line }; continue; }
      const attr = { k: 'attr', base: n, attr: a.v, line: t.line };
      if (this.is('(') && ['image', 'value', 'pos', 'val', 'succ', 'pred', 'length', 'range', 'high', 'low', 'left', 'right'].includes(a.v)) { this.next(); attr.arg = this.expr(); this.expect(')'); }
      n = attr; continue;
    }
    if (this.is('.') && this.peek(1).t === 'id') { this.next(); const s = this.next(); n = { k: 'name', name: s.v, raw: s.raw, line: s.line, prefix: n }; continue; }
    break;
  }
  return n;
};
P.parenOrAggregate = function () {
  const t = this.expect('('); const items = []; let agg = false;
  for (;;) {
    if (this.accept('others')) { this.expect('=>'); items.push({ others: true, v: this.expr() }); agg = true; }
    else {
      const e = this.expr();
      if (this.is('=>') || this.is('|') || this.is('to') || this.is('downto')) {
        const ch = [];
        let first = e;
        for (;;) { if (this.is('to') || this.is('downto')) { const dir = this.next().v; ch.push({ range: { l: first, dir, r: this.expr() } }); } else ch.push({ e: first }); if (this.accept('|')) { if (this.accept('others')) { ch.push({ others: true }); break; } first = this.expr(); continue; } break; }
        this.expect('=>'); items.push({ choices: ch, v: this.expr() }); agg = true;
      } else items.push({ v: e });
    }
    if (this.accept(',')) { agg = true; continue; }
    this.expect(')', 'para fechar o parêntese'); break;
  }
  if (!agg && items.length === 1 && !items[0].choices && !items[0].others) return items[0].v;
  return { k: 'agg', items, line: t.line };
};

/* ======================= VALORES E TIPOS ======================= */
const T = {
  std_logic: { kind: 'logic', name: 'std_logic' }, std_ulogic: { kind: 'logic', name: 'std_logic' },
  bit: { kind: 'bit', name: 'bit' }, boolean: { kind: 'bool', name: 'boolean' },
  integer: { kind: 'int', lo: -2147483648, hi: 2147483647, name: 'integer' },
  natural: { kind: 'int', lo: 0, hi: 2147483647, name: 'natural' }, positive: { kind: 'int', lo: 1, hi: 2147483647, name: 'positive' },
  time: { kind: 'time', name: 'time' }, string: { kind: 'string', name: 'string' }, character: { kind: 'char', name: 'character' },
  real: { kind: 'real', name: 'real' }
};
const VEC = { std_logic_vector: 'slv', std_ulogic_vector: 'slv', bit_vector: 'bv', unsigned: 'unsigned', signed: 'signed' };
function isVec(v) { return v && typeof v === 'object' && Array.isArray(v.vec); }
function isArr(v) { return v && typeof v === 'object' && Array.isArray(v.arr); }
function isStr(v) { return v && typeof v === 'object' && typeof v.str === 'string'; }
function isTime(v) { return v && typeof v === 'object' && typeof v.fs === 'number'; }
function isEnum(v) { return v && typeof v === 'object' && v.en; }
function isAgg(v) { return v && typeof v === 'object' && v.agg; }
function mkVec(chars, kind, left, dir) { const n = chars.length; return { vec: chars, kind: kind || 'slv', left: left === undefined ? n - 1 : left, dir: dir || 'downto' }; }
function vRight(v) { const n = (v.vec || v.arr).length; return v.dir === 'downto' ? v.left - n + 1 : v.left + n - 1; }
function vIdx(v, i, line) {
  const n = (v.vec || v.arr).length; const p = v.dir === 'downto' ? v.left - i : i - v.left;
  if (p < 0 || p >= n || !Number.isInteger(i)) throw new VErr('índice ' + i + ' fora da faixa ' + v.left + ' ' + v.dir + ' ' + vRight(v) + '.', line);
  return p;
}
function same(a, b) {
  if (isVec(a) && isVec(b)) return a.vec.length === b.vec.length && a.vec.every((c, i) => c === b.vec[i]);
  if (isArr(a) && isArr(b)) return a.arr.length === b.arr.length && a.arr.every((c, i) => same(c, b.arr[i]));
  if (isTime(a) && isTime(b)) return a.fs === b.fs;
  if (isEnum(a) && isEnum(b)) return a.en === b.en && a.i === b.i;
  if (isStr(a) && isStr(b)) return a.str === b.str;
  return a === b;
}
function clone(v) { if (isVec(v)) return { vec: v.vec.slice(), kind: v.kind, left: v.left, dir: v.dir }; if (isArr(v)) return { arr: v.arr.map(clone), left: v.left, dir: v.dir }; return v; }

const LV = 'UX01ZWLH-';
// tabelas IEEE 1164 (linha = a, coluna = b) na ordem U X 0 1 Z W L H -
const TAND = ['UU0UUU0UU', 'UX0XXX0XX', '000000000', 'UX01XX01X', 'UX0XXX0XX', 'UX0XXX0XX', '000000000', 'UX01XX01X', 'UX0XXX0XX'];
const TOR = ['UUU1UUU1U', 'UXX1XXX1X', 'UX01XX01X', '111111111', 'UXX1XXX1X', 'UXX1XXX1X', 'UX01XX01X', '111111111', 'UXX1XXX1X'];
const TXOR = ['UUUUUUUUU', 'UXXXXXXXX', 'UX01XX01X', 'UX10XX10X', 'UXXXXXXXX', 'UXXXXXXXX', 'UX01XX01X', 'UX10XX10X', 'UXXXXXXXX'];
const TRES = ['UUUUUUUUU', 'UXXXXXXXX', 'UX0X0000X', 'UXX11111X', 'UX01ZWLHX', 'UX01WWWWX', 'UX01LWLWX', 'UX01HWWHX', 'UXXXXXXXX'];
function lg(tab, a, b) { return tab[LV.indexOf(a)][LV.indexOf(b)]; }
function lnot(a) { return { U: 'U', X: 'X', '0': '1', '1': '0', Z: 'X', W: 'X', L: '1', H: '0', '-': 'X' }[a]; }
function logicOp(op, a, b) {
  let r;
  if (op === 'and' || op === 'nand') r = lg(TAND, a, b); else if (op === 'or' || op === 'nor') r = lg(TOR, a, b); else r = lg(TXOR, a, b);
  if (op === 'nand' || op === 'nor' || op === 'xnor') r = lnot(r);
  return r;
}
function resolve(vals) { return vals.reduce((acc, v) => acc === null ? v : lg(TRES, acc, v), null); }
function to01(c) { return c === 'H' ? '1' : c === 'L' ? '0' : c; }

function vecToInt(v, signed) {
  let n = 0; for (const c of v.vec) { const b = to01(c); if (b !== '0' && b !== '1') return null; n = n * 2 + (b === '1' ? 1 : 0); }
  if (signed && to01(v.vec[0]) === '1') n -= Math.pow(2, v.vec.length);
  return n;
}
function intToVec(n, w, kind) {
  const m = Math.pow(2, w); n = ((n % m) + m) % m; const s = n.toString(2).padStart(w, '0').slice(-w);
  return mkVec(s.split(''), kind || 'unsigned');
}

/* ======================= ELABORAÇÃO E SIMULAÇÃO ======================= */
function run(files, opts) {
  opts = opts || {};
  const maxFs = (opts.maxTimeNs || 1000) * 1e6;
  const maxSteps = opts.maxSteps || 3e6;
  const units = [];
  files.forEach(f => { let u; try { u = new Parser(lex(f.src, f.name)).file(); } catch (e) { if (e instanceof VErr && !e.file) e.file = f.name; throw e; } u.forEach(x => { x.file = f.name; units.push(x); }); });
  const ents = {}, archs = {};
  units.forEach(u => {
    if (u.k === 'entity') { if (ents[u.name]) throw new VErr('existem duas entities com o nome "' + u.raw + '".', u.line, u.file); ents[u.name] = u; }
    if (u.k === 'arch') { archs[u.of] = u; }
  });
  Object.keys(archs).forEach(k => { if (!ents[k]) { const a = archs[k]; throw new VErr('a architecture diz "of ' + a.ofRaw + '", mas não existe entity com esse nome. Confira se o nome está igual ao da entity.', a.line, a.file); } });
  Object.keys(ents).forEach(k => { if (!archs[k]) { const e = ents[k]; throw new VErr('a entity "' + e.raw + '" não tem architecture.', e.line, e.file); } });
  if (!Object.keys(ents).length) throw new VErr('não achei nenhuma entity.', 1, files[0] && files[0].name);
  // topo: entity que ninguém instancia
  const used = new Set();
  Object.values(archs).forEach(a => a.stmts.forEach(s => { if (s.k === 'inst') used.add(s.comp); }));
  let tops = Object.keys(ents).filter(k => !used.has(k));
  if (opts.top) tops = [opts.top];
  if (tops.length > 1) { const noPorts = tops.filter(k => !ents[k].ports.length); if (noPorts.length) tops = noPorts; }
  if (tops.length !== 1) throw new VErr('não sei qual entity é o testbench. Deixe só uma entity sem port (o testbench) e instancie o design dentro dela.', 1, files[files.length - 1].name);
  const topName = tops[0];

  /* ---------- estado do simulador ---------- */
  let now = 0, cycle = 0, steps = 0;
  const signals = [], procs = [], msgs = [];
  let stopReason = null, stopAt = null;
  const heap = [];
  function hpush(t, item) { heap.push({ t, item }); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p].t <= heap[i].t) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } }
  function hpop() { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l].t < heap[m].t) m = l; if (r < heap.length && heap[r].t < heap[m].t) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; }
  let deltaDrv = new Set();

  function Signal(name, path, type, init, top) {
    this.name = name; this.path = path; this.type = type; this.value = init; this.init = clone(init);
    this.drivers = new Map(); this.evCycle = -1; this.prev = init; this.top = top; this.hist = [{ t: 0, v: clone(init) }]; this.readers = new Set();
    signals.push(this);
  }

  /* ---------- tipos ---------- */
  function scopeLookup(sc, name) { for (let s = sc; s; s = s.parent) if (s.map.has(name)) return s.map.get(name); return null; }
  function findEnumLit(sc, name) { for (let s = sc; s; s = s.parent) if (s.enums && s.enums.has(name)) return s.enums.get(name); return null; }
  function resolveType(st, sc) {
    let base = T[st.name];
    let res;
    if (VEC[st.name]) res = { kind: 'vec', sub: VEC[st.name], elem: st.name === 'bit_vector' ? 'bit' : 'logic', name: st.name };
    else if (base) res = Object.assign({}, base);
    else {
      const d = scopeLookup(sc, st.name);
      if (!d || d.kind !== 'type') throw new VErr('o tipo "' + st.raw + '" não existe.' + (/std_logic|logic/.test(st.name) ? ' Confira a grafia: std_logic.' : (st.name === 'int' ? ' Use integer.' : ' Faltou "use IEEE.std_logic_1164.all;" ou declarar o tipo?')), st.line);
      res = Object.assign({}, d.type);
    }
    if (st.range) {
      if (res.kind === 'int') { const r = evalRange(st.range, sc); res.lo = Math.min(r.l, r.r); res.hi = Math.max(r.l, r.r); }
      else if (res.kind === 'vec' || res.kind === 'array') { const r = evalRange(st.range, sc); res.left = r.l; res.dir = r.dir; res.len = Math.max(0, r.dir === 'downto' ? r.l - r.r + 1 : r.r - r.l + 1); }
      else throw new VErr('o tipo ' + st.raw + ' não aceita tamanho entre parênteses.', st.line);
    }
    return res;
  }
  function evalRange(rg, sc, ctx) {
    if (rg.k === 'rattr') {
      const base = rg.node.base; const v = rangeOf(base, sc, ctx);
      if (rg.node.attr === 'reverse_range') return { l: v.r, dir: v.dir === 'to' ? 'downto' : 'to', r: v.l };
      return v;
    }
    const l = evalE(rg.l, sc, ctx), r = evalE(rg.r, sc, ctx);
    const lv = isEnum(l) ? l.i : l, rv = isEnum(r) ? r.i : r;
    if (typeof lv !== 'number' || typeof rv !== 'number') throw new VErr('os limites da faixa precisam ser números inteiros.', rg.l.line);
    return { l: lv, dir: rg.dir, r: rv, en: isEnum(l) ? l.en : null };
  }
  function rangeOf(base, sc, ctx) {
    if (base.k === 'name') { const d = scopeLookup(sc, base.name); if (d && d.kind === 'type') { const ty = d.type; if (ty.kind === 'int') return { l: ty.lo, dir: 'to', r: ty.hi }; if (ty.kind === 'enum') return { l: 0, dir: 'to', r: ty.lits.length - 1, en: ty }; if (ty.left !== undefined) return { l: ty.left, dir: ty.dir, r: ty.dir === 'downto' ? ty.left - ty.len + 1 : ty.left + ty.len - 1 }; } }
    const v = evalE(base, sc, ctx);
    if (isVec(v) || isArr(v)) return { l: v.left, dir: v.dir, r: vRight(v) };
    if (isStr(v)) return { l: 1, dir: 'to', r: v.str.length };
    throw new VErr("'range só funciona em vetores e tabelas.", base.line);
  }
  function defaultVal(ty, line) {
    switch (ty.kind) {
      case 'logic': return 'U';
      case 'bit': return '0';
      case 'bool': return false;
      case 'int': return ty.lo;
      case 'time': return { fs: 0 };
      case 'real': return 0;
      case 'char': return ' ';
      case 'string': return { str: '' };
      case 'enum': return { en: ty, i: 0 };
      case 'vec': if (ty.len === undefined) return null; return mkVec(new Array(ty.len).fill(ty.elem === 'bit' ? '0' : 'U'), ty.sub, ty.left, ty.dir);
      case 'array': if (ty.len === undefined) return null; { const arr = []; for (let i = 0; i < ty.len; i++) arr.push(defaultVal(ty.elemT, line)); return { arr, left: ty.left, dir: ty.dir }; }
    }
    return null;
  }
  function tname(ty) { if (!ty) return '?'; if (ty.kind === 'vec') return ty.name + (ty.len !== undefined ? '(' + ty.left + ' ' + ty.dir + ' ' + (ty.dir === 'downto' ? ty.left - ty.len + 1 : ty.left + ty.len - 1) + ')' : ''); if (ty.kind === 'enum') return ty.name; if (ty.kind === 'int' && (ty.lo !== -2147483648)) return 'integer range ' + ty.lo + ' to ' + ty.hi; return ty.name || ty.kind; }
  function vdesc(v) { if (isVec(v)) return '"' + v.vec.join('') + '" (' + v.vec.length + ' bits)'; if (typeof v === 'string') return "'" + v + "'"; if (isStr(v)) return '"' + v.str + '"'; if (isEnum(v)) return v.en.lits[v.i].raw; if (isTime(v)) return fmtTime(v.fs); if (typeof v === 'boolean') return v ? 'true' : 'false'; if (isArr(v)) return 'tabela'; return String(v); }

  /* coerce: adapta um valor ao tipo do alvo, com mensagens didáticas */
  function coerce(v, ty, line, what) {
    what = what || 'o sinal';
    if (isAgg(v)) return materialize(v, ty, line);
    switch (ty.kind) {
      case 'logic': case 'bit':
        if (typeof v === 'string' && v.length === 1) { if (ty.kind === 'bit' && v !== '0' && v !== '1') throw new VErr("o tipo bit só aceita '0' ou '1' (recebeu '" + v + "').", line); if (ty.kind === 'logic' && LV.indexOf(v) < 0) throw new VErr("valor '" + v + "' não existe em std_logic.", line); return v; }
        if (typeof v === 'number') throw new VErr(what + ' é ' + ty.name + ' e recebeu o número ' + v + ". Bit se escreve com aspas simples: '" + (v === 1 ? '1' : '0') + "'.", line);
        if (isVec(v) && v.vec.length === 1) throw new VErr(what + ' é um bit só e recebeu um vetor de 1 bit. Use aspas simples: ' + "'" + v.vec[0] + "'.", line);
        if (isStr(v)) throw new VErr(what + ' é um bit só (' + ty.name + ') e recebeu "' + v.str + '". Um bit usa aspas simples, por exemplo ' + "'1'.", line);
        if (typeof v === 'boolean') throw new VErr(what + ' é ' + ty.name + ' e recebeu true/false. Use uma condição dentro de if, ou escreva ' + "'1'/'0'.", line);
        throw new VErr(what + ' é ' + ty.name + ' e recebeu ' + vdesc(v) + '.', line);
      case 'bool':
        if (typeof v === 'boolean') return v; throw new VErr(what + ' é boolean e recebeu ' + vdesc(v) + '.', line);
      case 'int':
        if (typeof v !== 'number') {
          if (isVec(v)) throw new VErr(what + ' é integer e recebeu um vetor. Converta com to_integer(unsigned(x)).', line);
          throw new VErr(what + ' é integer e recebeu ' + vdesc(v) + '.', line);
        }
        if (!Number.isInteger(v)) v = Math.trunc(v);
        if (v < ty.lo || v > ty.hi) throw new VErr('o valor ' + v + ' está fora da faixa de ' + what + ' (' + ty.lo + ' to ' + ty.hi + ').', line);
        return v;
      case 'real': if (typeof v === 'number') return v; throw new VErr(what + ' é real e recebeu ' + vdesc(v) + '.', line);
      case 'time': if (isTime(v)) return v; throw new VErr(what + ' é time e recebeu ' + vdesc(v) + '. Escreva com unidade, como 10 ns.', line);
      case 'enum':
        if (isEnum(v) && v.en.name === ty.name) return v;
        if (isEnum(v)) throw new VErr(what + ' é do tipo ' + ty.raw + ' e recebeu ' + v.en.lits[v.i].raw + ', que é de outro tipo.', line);
        throw new VErr(what + ' é do tipo ' + (ty.raw || ty.name) + ' e só aceita: ' + ty.lits.map(l => l.raw).join(', ') + '.', line);
      case 'string': case 'char': if (isStr(v)) return v; if (typeof v === 'string') return v; throw new VErr(what + ' é texto.', line);
      case 'vec': {
        let chars;
        if (isVec(v)) chars = v.vec.slice();
        else if (isStr(v)) { chars = v.str.split(''); for (const c of chars) if (LV.indexOf(c.toUpperCase()) < 0) throw new VErr('"' + v.str + '" tem o caractere "' + c + '", que não é um bit.', line); chars = chars.map(c => c.toUpperCase()); }
        else if (typeof v === 'string' && v.length === 1) { if (ty.len === 1) chars = [v]; else throw new VErr(what + ' é um vetor de ' + ty.len + " bits e recebeu um bit só '" + v + "'. Para zerar tudo use (others => '0').", line); }
        else if (typeof v === 'number') throw new VErr(what + ' é um vetor e recebeu o número ' + v + '. Use aspas duplas ("0101") ou converta com std_logic_vector(to_unsigned(' + v + ', ' + (ty.len || 'N') + ')).', line);
        else throw new VErr(what + ' é um vetor e recebeu ' + vdesc(v) + '.', line);
        if (ty.len !== undefined && chars.length !== ty.len) throw new VErr('tamanhos diferentes: ' + what + ' tem ' + ty.len + ' bits e recebeu ' + chars.length + ' (' + vdesc(v) + ').', line);
        if (ty.elem === 'bit') chars.forEach(c => { if (c !== '0' && c !== '1') throw new VErr("bit_vector só aceita 0 e 1.", line); });
        return mkVec(chars, ty.sub, ty.len !== undefined ? ty.left : chars.length - 1, ty.len !== undefined ? ty.dir : 'downto');
      }
      case 'array': {
        if (!isArr(v)) throw new VErr(what + ' é uma tabela (array) e recebeu ' + vdesc(v) + '.', line);
        if (ty.len !== undefined && v.arr.length !== ty.len) throw new VErr('a tabela tem ' + ty.len + ' posições e recebeu ' + v.arr.length + ' valores.', line);
        return { arr: v.arr.map(x => coerce(x, ty.elemT, line, 'cada item da tabela')), left: ty.len !== undefined ? ty.left : 0, dir: ty.len !== undefined ? ty.dir : 'to' };
      }
    }
    return v;
  }
  function materialize(agg, ty, line) {
    if (ty.kind !== 'vec' && ty.kind !== 'array') throw new VErr('agregado ( ... ) só serve para vetores e tabelas.', line);
    const items = agg.agg; const named = items.some(it => it.choices); const othersIt = items.find(it => it.others);
    let len = ty.len;
    if (len === undefined) { if (othersIt) throw new VErr('"others" precisa saber o tamanho do vetor.', line); len = items.length; }
    const left = ty.len !== undefined ? ty.left : (ty.kind === 'vec' ? len - 1 : 0), dir = ty.len !== undefined ? ty.dir : (ty.kind === 'vec' ? 'downto' : 'to');
    const out = new Array(len).fill(undefined);
    const elemT = ty.kind === 'vec' ? (ty.elem === 'bit' ? T.bit : T.std_logic) : ty.elemT;
    const pos = i => (dir === 'downto' ? left - i : i - left);
    if (!named) { let k = 0; items.forEach(it => { if (it.others) return; if (k >= len) throw new VErr('valores demais no agregado: o alvo tem ' + len + ' posições.', line); out[k++] = coerce(it.val, elemT, line, 'cada posição'); }); }
    else items.forEach(it => { if (!it.choices) return; it.choices.forEach(c => { if (c.others) return; if (c.range) { const lo = Math.min(c.range.l, c.range.r), hi = Math.max(c.range.l, c.range.r); for (let i = lo; i <= hi; i++) out[pos(i)] = coerce(it.val, elemT, line); } else out[pos(c.e)] = coerce(it.val, elemT, line); }); });
    for (let i = 0; i < len; i++) if (out[i] === undefined) { if (!othersIt) throw new VErr('faltam valores no agregado: o alvo tem ' + len + ' posições.', line); out[i] = coerce(othersIt.val, elemT, line); }
    return ty.kind === 'vec' ? mkVec(out, ty.sub, left, dir) : { arr: out, left, dir };
  }

  /* ---------- escopos e declarações ---------- */
  function Scope(parent, path) { this.parent = parent; this.map = new Map(); this.enums = new Map(); this.path = path || (parent && parent.path) || ''; }
  function declType(d, sc) {
    let ty;
    if (d.def.kind === 'enum') { ty = { kind: 'enum', name: d.name, raw: d.raw, lits: d.def.lits }; d.def.lits.forEach((l, i) => { sc.enums.set(l.v, { en: ty, i }); }); }
    else if (d.def.kind === 'array') { const elemT = resolveType(d.def.elem, sc); ty = { kind: 'array', name: d.name, raw: d.raw, elemT }; if (d.def.range) { const r = evalRange(d.def.range, sc); ty.left = r.l; ty.dir = r.dir; ty.len = Math.abs(r.l - r.r) + 1; } }
    else { const r = evalRange(d.def.range, sc); ty = { kind: 'int', name: d.name, lo: Math.min(r.l, r.r), hi: Math.max(r.l, r.r) }; }
    sc.map.set(d.name, { kind: 'type', type: ty });
  }
  function declare(decls, sc, ctx) {
    decls.forEach(d => {
      if (d.k === 'type') return declType(d, sc);
      if (d.k === 'subtype') { sc.map.set(d.name, { kind: 'type', type: resolveType(d.st, sc) }); return; }
      if (d.k === 'component') { sc.map.set(d.name, { kind: 'component', decl: d }); return; }
      const ty = resolveType(d.st, sc);
      d.names.forEach(n => {
        if (sc.map.has(n.name)) throw new VErr('"' + n.raw + '" foi declarado duas vezes.', d.line);
        let init = d.init ? coerce(evalE(d.init, sc, ctx), ty, d.line, '"' + n.raw + '"') : defaultVal(ty, d.line);
        let tt = ty;
        if (init && (ty.kind === 'vec' || ty.kind === 'array') && ty.len === undefined) { tt = Object.assign({}, ty, { len: (init.vec || init.arr).length, left: init.left, dir: init.dir }); }
        if (init === null) throw new VErr('"' + n.raw + '" precisa de tamanho, por exemplo std_logic_vector(7 downto 0).', d.line);
        if (d.k === 'signal') { const s = new Signal(n.raw, (sc.path ? sc.path + '.' : '') + n.raw, tt, init, !sc.path); sc.map.set(n.name, { kind: 'sig', sig: s, raw: n.raw }); }
        else if (d.k === 'constant') sc.map.set(n.name, { kind: 'const', val: init, type: tt, raw: n.raw });
        else sc.map.set(n.name, { kind: 'var', ref: { v: init }, type: tt, raw: n.raw });
      });
    });
  }

  /* ---------- avaliação de expressões ---------- */
  function lookupName(node, sc) {
    const d = scopeLookup(sc, node.name);
    if (d) return d;
    const en = findEnumLit(sc, node.name);
    if (en) return { kind: 'const', val: en };
    return null;
  }
  function undeclared(node) {
    const tips = { std_logic_vector: '', clk: ' Declare: signal clk : std_logic;' };
    return new VErr('"' + node.raw + '" não foi declarado.' + (tips[node.name] || ' Confira a grafia ou declare com signal (na architecture) ou variable (no process).'), node.line);
  }
  function sigOf(node, sc) {
    if (node.k === 'name') { const d = lookupName(node, sc); if (d && d.kind === 'sig') return d.sig; }
    return null;
  }
  function evalE(e, sc, ctx) {
    switch (e.k) {
      case 'lit': return e.v;
      case 'now': return { fs: now };
      case 'agg': return { agg: e.items.map(it => ({ others: it.others, choices: it.choices && it.choices.map(c => c.others ? { others: true } : c.range ? { range: { l: evalE(c.range.l, sc, ctx), r: evalE(c.range.r, sc, ctx) } } : { e: (x => isEnum(x) ? x.i : x)(evalE(c.e, sc, ctx)) }), val: evalE(it.v, sc, ctx) })) };
      case 'name': {
        if (e.prefix) { /* ieee.std_logic_1164.x ou work.x */ return evalE({ k: 'name', name: e.name, raw: e.raw, line: e.line }, sc, ctx); }
        const d = lookupName(e, sc);
        if (!d) throw undeclared(e);
        if (d.kind === 'sig') { if (ctx && ctx.reads) ctx.reads.add(d.sig); return d.sig.value; }
        if (d.kind === 'const') return d.val;
        if (d.kind === 'var') return d.ref.v;
        if (d.kind === 'type') throw new VErr('"' + e.raw + '" é um tipo, não um valor.', e.line);
        throw new VErr('"' + e.raw + '" não pode ser usado como valor.', e.line);
      }
      case 'un': {
        const v = evalE(e.e, sc, ctx);
        if (e.op === 'not') { if (typeof v === 'boolean') return !v; if (typeof v === 'string') return lnot(v); if (isVec(v)) return mkVec(v.vec.map(lnot), v.kind, v.left, v.dir); throw new VErr('not não funciona com ' + vdesc(v) + '.', e.line); }
        if (e.op === 'neg') { if (typeof v === 'number') return -v; if (isTime(v)) return { fs: -v.fs }; throw new VErr('sinal de menos não funciona com ' + vdesc(v) + '.', e.line); }
        if (e.op === 'abs') { if (typeof v === 'number') return Math.abs(v); throw new VErr('abs só funciona com números.', e.line); }
        break;
      }
      case 'bin': return binop(e, sc, ctx);
      case 'qual': return evalE(e.e, sc, ctx);
      case 'attr': return attr(e, sc, ctx);
      case 'call': return call(e, sc, ctx);
    }
    throw new VErr('expressão não suportada.', e.line);
  }
  function asInt(v, line, what) { if (typeof v === 'number') return v; if (isEnum(v)) return v.i; throw new VErr((what || 'o índice') + ' precisa ser um número inteiro (recebeu ' + vdesc(v) + ').', line); }
  function binop(e, sc, ctx) {
    const op = e.op;
    let a = evalE(e.l, sc, ctx), b = evalE(e.r, sc, ctx);
    if (isAgg(a) && (isVec(b) || isArr(b))) a = materialize(a, { kind: isVec(b) ? 'vec' : 'array', sub: b.kind, elem: 'logic', len: (b.vec || b.arr).length, left: b.left, dir: b.dir, elemT: T.std_logic }, e.line);
    if (isAgg(b) && (isVec(a) || isArr(a))) b = materialize(b, { kind: isVec(a) ? 'vec' : 'array', sub: a.kind, elem: 'logic', len: (a.vec || a.arr).length, left: a.left, dir: a.dir, elemT: T.std_logic }, e.line);
    if (isStr(a) && isVec(b) && op !== '&') a = mkVec(a.str.toUpperCase().split(''), b.kind);
    if (isStr(b) && isVec(a) && op !== '&') b = mkVec(b.str.toUpperCase().split(''), a.kind);
    if (LOGIC.includes(op)) {
      if (typeof a === 'boolean' && typeof b === 'boolean') { const r = op === 'and' || op === 'nand' ? a && b : op === 'or' || op === 'nor' ? a || b : a !== b; return op === 'nand' || op === 'nor' || op === 'xnor' ? !r : r; }
      if (typeof a === 'string' && typeof b === 'string' && a.length === 1 && b.length === 1) return logicOp(op, a, b);
      if (isVec(a) && isVec(b)) { if (a.vec.length !== b.vec.length) throw new VErr('"' + op + '" entre vetores de tamanhos diferentes (' + a.vec.length + ' e ' + b.vec.length + ' bits).', e.line); return mkVec(a.vec.map((c, i) => logicOp(op, c, b.vec[i])), a.kind, a.left, a.dir); }
      if ((typeof a === 'boolean') !== (typeof b === 'boolean')) throw new VErr('"' + op + '" misturando condição (true/false) com bit. Compare o bit primeiro: (a = ' + "'1') " + op + ' (b = ' + "'1').", e.line);
      throw new VErr('"' + op + '" não funciona entre ' + vdesc(a) + ' e ' + vdesc(b) + '.', e.line);
    }
    if (op === '=' || op === '/=') {
      if (typeof a === 'number' && isVec(b)) b = vecToInt(b, b.kind === 'signed');
      if (typeof b === 'number' && isVec(a)) { if (a.kind === 'slv' || a.kind === 'bv') throw new VErr('comparação de vetor com número. Use "0101" com aspas duplas ou to_integer(unsigned(x)) = ' + b + '.', e.line); a = vecToInt(a, a.kind === 'signed'); }
      if (typeof a === 'number' && typeof b === 'string') throw new VErr("comparação de número com bit: use '" + (a === 1 ? '1' : '0') + "' com aspas simples.", e.line);
      if (typeof b === 'number' && typeof a === 'string' && a.length === 1) throw new VErr("comparação de bit com o número " + b + ". Bit se escreve com aspas simples: '" + (b === 1 ? '1' : '0') + "'.", e.line);
      if (isVec(a) && isVec(b) && a.vec.length !== b.vec.length) throw new VErr('comparação entre vetores de tamanhos diferentes (' + a.vec.length + ' e ' + b.vec.length + ' bits).', e.line);
      if (isStr(a) && typeof b === 'string' || isStr(b) && typeof a === 'string') throw new VErr("aspas duplas são para vetor. Para um bit use aspas simples: '1'.", e.line);
      const r = same(a, b); return op === '=' ? r : !r;
    }
    if (['<', '<=', '>', '>='].includes(op)) {
      let x = a, y = b;
      if (isVec(x)) x = vecToInt(x, x.kind === 'signed'); if (isVec(y)) y = vecToInt(y, y.kind === 'signed');
      if (isEnum(x)) x = x.i; if (isEnum(y)) y = y.i; if (isTime(x)) x = x.fs; if (isTime(y)) y = y.fs;
      if (typeof x === 'string' && typeof y === 'string') { x = LV.indexOf(x); y = LV.indexOf(y); }
      if (typeof x !== 'number' || typeof y !== 'number') throw new VErr('"' + op + '" precisa de números dos dois lados.', e.line);
      return op === '<' ? x < y : op === '<=' ? x <= y : op === '>' ? x > y : x >= y;
    }
    if (op === '&') {
      if (isStr(a) || isStr(b)) {
        const sa = isStr(a) ? a.str : typeof a === 'string' ? a : null, sb = isStr(b) ? b.str : typeof b === 'string' ? b : null;
        if (sa !== null && sb !== null) return { str: sa + sb };
        if (isVec(a) && sb !== null) return mkVec(a.vec.concat(sb.toUpperCase().split('')), a.kind);
        if (isVec(b) && sa !== null) return mkVec(sa.toUpperCase().split('').concat(b.vec), b.kind);
        throw new VErr('para juntar texto com número use integer\'image(n), por exemplo "valor " & integer\'image(x).', e.line);
      }
      const ca = typeof a === 'string' ? [a] : isVec(a) ? a.vec : null, cb = typeof b === 'string' ? [b] : isVec(b) ? b.vec : null;
      if (ca && cb) return mkVec(ca.concat(cb), isVec(a) ? a.kind : isVec(b) ? b.kind : 'slv');
      throw new VErr('"&" junta bits e vetores. Não funciona com ' + vdesc(isVec(a) || typeof a === 'string' ? b : a) + '.', e.line);
    }
    if (['+', '-', '*', '/', 'mod', 'rem', '**'].includes(op)) {
      if (isTime(a) || isTime(b)) {
        if (isTime(a) && isTime(b)) { if (op === '+') return { fs: a.fs + b.fs }; if (op === '-') return { fs: a.fs - b.fs }; if (op === '/') return Math.trunc(a.fs / b.fs); }
        if (isTime(a) && typeof b === 'number') { if (op === '*') return { fs: a.fs * b }; if (op === '/') return { fs: Math.trunc(a.fs / b) }; }
        if (typeof a === 'number' && isTime(b) && op === '*') return { fs: a * b.fs };
        throw new VErr('conta com tempo não suportada (' + op + ').', e.line);
      }
      if (isVec(a) || isVec(b)) {
        const va = isVec(a) ? a : null, vb = isVec(b) ? b : null; const ref = va || vb; const signedK = ref.kind === 'signed';
        const ia = isVec(a) ? vecToInt(a, a.kind === 'signed') : asInt(a, e.line, 'o número'), ib = isVec(b) ? vecToInt(b, b.kind === 'signed') : asInt(b, e.line, 'o número');
        const w = Math.max(va ? va.vec.length : 0, vb ? vb.vec.length : 0);
        if (ia === null || ib === null) return mkVec(new Array(w).fill('X'), ref.kind);
        let r; switch (op) { case '+': r = ia + ib; break; case '-': r = ia - ib; break; case '*': return intToVec(ia * ib, (va ? va.vec.length : w) + (vb ? vb.vec.length : w), ref.kind); case '/': r = Math.trunc(ia / ib); break; case 'mod': r = ((ia % ib) + ib) % ib; break; case 'rem': r = ia % ib; break; default: throw new VErr('operação não suportada em vetor.', e.line); }
        return intToVec(r, w, ref.kind === 'slv' ? 'slv' : ref.kind);
      }
      if (typeof a !== 'number' || typeof b !== 'number') {
        if (typeof a === 'string' || typeof b === 'string') throw new VErr('"' + op + '" não funciona com bits. Para contar use integer ou unsigned.', e.line);
        throw new VErr('"' + op + '" precisa de números.', e.line);
      }
      switch (op) {
        case '+': return a + b; case '-': return a - b; case '*': return a * b;
        case '/': if (b === 0) throw new VErr('divisão por zero.', e.line); return Math.trunc(a / b);
        case 'mod': if (b === 0) throw new VErr('mod por zero.', e.line); return ((a % b) + b) % b;
        case 'rem': return a % b; case '**': return Math.pow(a, b);
      }
    }
    if (['sll', 'srl', 'rol', 'ror', 'sla', 'sra'].includes(op)) {
      if (!isVec(a)) throw new VErr(op + ' só funciona com vetores.', e.line); const n = asInt(b, e.line); const v = a.vec.slice(); const z = '0';
      for (let k = 0; k < n; k++) { if (op === 'sll' || op === 'sla') { v.shift(); v.push(z); } else if (op === 'srl') { v.pop(); v.unshift(z); } else if (op === 'sra') { v.pop(); v.unshift(v[0]); } else if (op === 'rol') v.push(v.shift()); else v.unshift(v.pop()); }
      return mkVec(v, a.kind, a.left, a.dir);
    }
    throw new VErr('operador "' + op + '" não suportado.', e.line);
  }
  function attr(e, sc, ctx) {
    const a = e.attr;
    if (a === 'image') {
      const v = evalE(e.arg, sc, ctx);
      if (isTime(v)) return { str: fmtTime(v.fs) };
      if (isEnum(v)) return { str: v.en.lits[v.i].raw.toLowerCase() };
      if (typeof v === 'string') return { str: "'" + v + "'" };
      if (typeof v === 'boolean') return { str: v ? 'true' : 'false' };
      if (isVec(v)) return { str: v.vec.join('') };
      return { str: String(v) };
    }
    if (a === 'event' || a === 'last_value' || a === 'stable' || a === 'active') {
      const s = sigOf(e.base, sc); if (!s) throw new VErr("'" + a + ' só funciona em signal.', e.line); if (ctx && ctx.reads) ctx.reads.add(s);
      if (a === 'event') return s.evCycle === cycle; if (a === 'stable') return s.evCycle !== cycle; if (a === 'active') return s.evCycle === cycle; return s.prev;
    }
    if (a === 'pos') { const v = evalE(e.arg, sc, ctx); return isEnum(v) ? v.i : v; }
    if (a === 'val') { const d = scopeLookup(sc, e.base.name); const i = asInt(evalE(e.arg, sc, ctx), e.line); if (d && d.kind === 'type' && d.type.kind === 'enum') return { en: d.type, i }; return i; }
    if (a === 'succ' || a === 'pred') { const v = evalE(e.arg, sc, ctx); if (isEnum(v)) return { en: v.en, i: v.i + (a === 'succ' ? 1 : -1) }; return v + (a === 'succ' ? 1 : -1); }
    const r = rangeOf(e.base, sc, ctx);
    if (r.en && (a === 'high' || a === 'low' || a === 'left' || a === 'right')) { const i = a === 'left' || a === 'low' ? r.l : r.r; return { en: r.en, i }; }
    if (a === 'length') return Math.abs(r.l - r.r) + 1;
    if (a === 'high') return Math.max(r.l, r.r); if (a === 'low') return Math.min(r.l, r.r);
    if (a === 'left') return r.l; if (a === 'right') return r.r;
    if (a === 'range') throw new VErr("'range só pode ser usado em faixas, como em for i in x'range loop.", e.line);
    throw new VErr("atributo '" + a + ' não suportado.', e.line);
  }
  function call(e, sc, ctx) {
    const fn = e.fn;
    if (fn.k === 'name' && !lookupName(fn, sc)) {
      const nm = fn.name, args = e.args;
      const arg = i => { if (!args[i]) throw new VErr(nm + ' precisa de ' + (i + 1) + ' argumento(s).', e.line); return evalE(args[i], sc, ctx); };
      switch (nm) {
        case 'rising_edge': case 'falling_edge': {
          let node = args[0], bit = null;
          if (node && node.k === 'call' && node.args.length === 1 && node.args[0].k !== 'range') { bit = asInt(evalE(node.args[0], sc, ctx), e.line); node = node.fn; }
          const s = node && node.k === 'name' ? sigOf(node, sc) : null; if (!s) throw new VErr(nm + '() precisa receber um signal, como ' + nm + '(clk).', e.line);
          if (ctx && ctx.reads) ctx.reads.add(s);
          const at = x => bit === null ? x : x.vec[vIdx(x, bit, e.line)];
          const v = to01(at(s.value)), p = to01(at(s.prev));
          return s.evCycle === cycle && (nm === 'rising_edge' ? v === '1' && p === '0' : v === '0' && p === '1');
        }
        case 'to_integer': case 'conv_integer': { const v = arg(0); if (typeof v === 'number') return v; if (!isVec(v)) throw new VErr(nm + ' espera um vetor unsigned ou signed.', e.line); if (v.kind === 'slv' && nm === 'to_integer') throw new VErr('to_integer não aceita std_logic_vector direto. Use to_integer(unsigned(x)).', e.line); const n = vecToInt(v, v.kind === 'signed'); if (n === null) return 0; return n; }
        case 'to_unsigned': case 'to_signed': case 'conv_std_logic_vector': { const n = asInt(arg(0), e.line, 'o valor'), w = asInt(arg(1), e.line, 'o tamanho'); return intToVec(n, w, nm === 'to_signed' ? 'signed' : nm === 'to_unsigned' ? 'unsigned' : 'slv'); }
        case 'unsigned': case 'signed': case 'std_logic_vector': case 'std_ulogic_vector': case 'bit_vector': { const v = arg(0); if (isVec(v)) return mkVec(v.vec.slice(), VEC[nm], v.left, v.dir); if (isStr(v)) return mkVec(v.str.split(''), VEC[nm]); if (typeof v === 'number') throw new VErr(nm + '(' + v + ') não converte número. Use ' + (nm === 'std_logic_vector' ? 'std_logic_vector(to_unsigned(' + v + ', N))' : 'to_' + nm + '(' + v + ', N)') + '.', e.line); throw new VErr(nm + '() espera um vetor.', e.line); }
        case 'integer': { const v = arg(0); if (typeof v === 'number') return Math.trunc(v); throw new VErr('integer() só converte números. Para vetores use to_integer(unsigned(x)).', e.line); }
        case 'resize': { const v = arg(0), w = asInt(arg(1), e.line); const n = vecToInt(v, v.kind === 'signed'); return intToVec(n === null ? 0 : n, w, v.kind); }
        case 'shift_left': case 'shift_right': { const v = arg(0); return binop({ op: nm === 'shift_left' ? 'sll' : 'srl', l: { k: 'lit', v }, r: args[1], line: e.line }, sc, ctx); }
        case 'rotate_left': case 'rotate_right': { const v = arg(0), c = arg(1); if (!isVec(v)) throw new VErr(nm + ' espera um vetor unsigned ou signed.', e.line); const len = v.vec.length, k = ((nm === 'rotate_left' ? c : -c) % len + len) % len; return mkVec(v.vec.slice(k).concat(v.vec.slice(0, k)), v.kind, v.left, v.dir); }
        case 'to_stdlogicvector': case 'to_slv': { const v = arg(0); return mkVec(v.vec.slice(), 'slv', v.left, v.dir); }
        case 'to_string': { const v = arg(0); return { str: isVec(v) ? v.vec.join('') : isEnum(v) ? v.en.lits[v.i].raw : typeof v === 'string' ? v : String(isTime(v) ? fmtTime(v.fs) : v) }; }
        case 'maximum': return Math.max(arg(0), arg(1)); case 'minimum': return Math.min(arg(0), arg(1));
      }
      throw undeclared(fn);
    }
    // indexação ou fatia
    let base;
    if (fn.k === 'name') { const d = lookupName(fn, sc); if (!d) throw undeclared(fn); if (d.kind === 'type') { /* conversão de tipo do usuário */ return evalE(e.args[0], sc, ctx); } base = evalE(fn, sc, ctx); }
    else base = evalE(fn, sc, ctx);
    if (e.args.length !== 1) throw new VErr('índice com mais de um valor não é suportado.', e.line);
    const a0 = e.args[0];
    if (!isVec(base) && !isArr(base) && !isStr(base)) throw new VErr('"' + (fn.raw || 'isso') + '" não é vetor nem tabela, então não aceita índice entre parênteses.', e.line);
    if (isStr(base)) base = { arr: base.str.split(''), left: 1, dir: 'to' };
    const list = base.vec || base.arr;
    if (a0.k === 'range') {
      const l = asInt(evalE(a0.l, sc, ctx), e.line), r = asInt(evalE(a0.r, sc, ctx), e.line);
      if (a0.dir !== base.dir) throw new VErr('a fatia usa "' + a0.dir + '", mas o vetor foi declarado com "' + base.dir + '".', e.line);
      const p1 = vIdx(base, l, e.line), p2 = vIdx(base, r, e.line); const sl = list.slice(p1, p2 + 1);
      return base.vec ? mkVec(sl, base.kind, l, base.dir) : { arr: sl, left: l, dir: base.dir };
    }
    const i = asInt(evalE(a0, sc, ctx), e.line);
    return list[vIdx(base, i, e.line)];
  }

  /* ---------- alvo de atribuição ---------- */
  function targetInfo(tg, sc, ctx) {
    // devolve {root decl, path de índices}
    if (tg.k === 'name') { const d = lookupName(tg, sc); if (!d) throw undeclared(tg); return { d, idx: [], raw: tg.raw }; }
    if (tg.k === 'call') {
      const inner = targetInfo(tg.fn, sc, ctx); const a = tg.args[0];
      if (a.k === 'range') inner.idx.push({ l: asInt(evalE(a.l, sc, ctx), tg.line), r: asInt(evalE(a.r, sc, ctx), tg.line), dir: a.dir });
      else inner.idx.push({ i: asInt(evalE(a, sc, ctx), tg.line) });
      return inner;
    }
    throw new VErr('alvo de atribuição inválido.', tg.line);
  }
  function typeAtPath(ty, idx) {
    let t = ty;
    for (const s of idx) {
      if (s.i !== undefined) { if (t.kind === 'vec') t = t.elem === 'bit' ? T.bit : T.std_logic; else if (t.kind === 'array') t = t.elemT; else throw new VErr('isso não é vetor, então não aceita índice.', 0); }
      else { t = Object.assign({}, t, { len: Math.abs(s.l - s.r) + 1, left: s.l, dir: s.dir }); }
    }
    return t;
  }
  function setAtPath(whole, idx, v, line) {
    if (!idx.length) return v;
    const out = clone(whole); let cur = out;
    for (let k = 0; k < idx.length; k++) {
      const s = idx[k]; const list = cur.vec || cur.arr;
      if (s.i !== undefined) { const p = vIdx(cur, s.i, line); if (k === idx.length - 1) list[p] = v; else cur = list[p]; }
      else { const p1 = vIdx(cur, s.l, line); const src = v.vec || v.arr; for (let j = 0; j < src.length; j++) list[p1 + j] = src[j]; }
    }
    return out;
  }

  /* ---------- execução de comandos (geradores) ---------- */
  function* execList(list, sc, P) { for (const s of list) { const r = yield* exec(s, sc, P); if (r) return r; } return null; }
  function cond(e, sc, P, what) {
    const v = evalE(e, sc, P);
    if (typeof v === 'boolean') return v;
    if (typeof v === 'string' && v.length === 1) throw new VErr((what || 'a condição') + " precisa ser verdadeiro ou falso. Em vez de só o sinal, compare: x = '1'.", e.line);
    throw new VErr((what || 'a condição') + ' precisa ser verdadeiro ou falso, mas deu ' + vdesc(v) + '.', e.line);
  }
  function matchChoice(v, choices, line) {
    for (const c of choices) {
      if (c.others) return true;
      if (c.range) { const x = isEnum(v) ? v.i : v; const lo = Math.min(c.range.l, c.range.r), hi = Math.max(c.range.l, c.range.r); if (x >= lo && x <= hi) return true; continue; }
      let cv = c.v;
      if (isStr(cv) && isVec(v)) { if (cv.str.length !== v.vec.length) throw new VErr('no case, "' + cv.str + '" tem ' + cv.str.length + ' bits, mas o valor testado tem ' + v.vec.length + '.', line); cv = mkVec(cv.str.toUpperCase().split(''), v.kind); }
      if (same(v, cv)) return true;
    }
    return false;
  }
  function evalChoices(choices, sc, P) { return choices.map(c => c.others ? { others: true } : c.range ? { range: { l: asInt(evalE(c.range.l, sc, P), 0), r: asInt(evalE(c.range.r, sc, P), 0) } } : { v: evalE(c.e, sc, P) }); }
  function checkCaseCover(sel, alts, line) {
    if (alts.some(a => a.choices.some(c => c.others))) return;
    if (isEnum(sel)) { const seen = new Set(); alts.forEach(a => a.choices.forEach(c => { if (isEnum(c.v)) seen.add(c.v.i); })); if (seen.size >= sel.en.lits.length) return; const miss = sel.en.lits.filter((l, i) => !seen.has(i)).map(l => l.raw); throw new VErr('o case não cobre todos os estados. Faltam: ' + miss.join(', ') + '. Acrescente esses when ou "when others => ...".', line); }
    if (isVec(sel) && sel.vec.length <= 6 && sel.kind === 'bv') { const seen = new Set(); alts.forEach(a => a.choices.forEach(c => { if (isStr(c.v)) seen.add(c.v.str); })); if (seen.size >= Math.pow(2, sel.vec.length)) return; }
    if (typeof sel === 'boolean' || typeof sel === 'number') return;
    if (typeof sel === 'string' && sel.length === 1) { const seen = new Set(); alts.forEach(a => a.choices.forEach(c => seen.add(c.v))); if (seen.has('0') && seen.has('1') && (seen.size >= 9)) return; if (seen.size === 2 && seen.has('0') && seen.has('1')) { /* bit */ return; } }
    throw new VErr('o case precisa cobrir todos os valores possíveis. Acrescente "when others => ..." no final.', line);
  }

  function* exec(s, sc, P) {
    if (++steps > maxSteps) { throw new VErr('a simulação passou do limite de passos. Algum process roda sem parar? Todo process precisa de wait ou de lista de sensibilidade.', s.line); }
    switch (s.k) {
      case 'sassign': {
        const ti = targetInfo(s.target, sc, P);
        if (ti.d.kind === 'var') throw new VErr('"' + ti.raw + '" é variable: use ":=" em vez de "<=".', s.line);
        if (ti.d.kind !== 'sig') throw new VErr('"' + ti.raw + '" não é signal, não pode receber "<=".', s.line);
        const sig = ti.d.sig;
        if (ti.d.mode === 'in') throw new VErr('"' + ti.raw + '" é uma entrada (in). Dentro do circuito não dá para mudar uma entrada.', s.line);
        const tt = typeAtPath(sig.type, ti.idx);
        const els = s.wave.map(w => ({ v: coerce(evalE(w.v, sc, P), tt, s.line, '"' + ti.raw + '"'), after: w.after ? evalE(w.after, sc, P) : null }));
        schedule(P, sig, ti.idx, els, s.line);
        return null;
      }
      case 'vassign': {
        const ti = targetInfo(s.target, sc, P);
        if (ti.d.kind === 'sig') throw new VErr('"' + ti.raw + '" é signal: use "<=" em vez de ":=".', s.line);
        if (ti.d.kind !== 'var') throw new VErr('"' + ti.raw + '" não é variable.', s.line);
        const tt = typeAtPath(ti.d.type, ti.idx);
        const v = coerce(evalE(s.v, sc, P), tt, s.line, '"' + ti.raw + '"');
        ti.d.ref.v = setAtPath(ti.d.ref.v, ti.idx, v, s.line);
        return null;
      }
      case 'if': {
        for (const arm of s.arms) if (cond(arm.cond, sc, P, 'a condição do if')) return yield* execList(arm.body, sc, P);
        if (s.els) return yield* execList(s.els, sc, P);
        return null;
      }
      case 'case': {
        const v = evalE(s.sel, sc, P);
        const alts = s.alts.map(a => ({ choices: evalChoices(a.choices, sc, P), body: a.body }));
        checkCaseCover(v, alts, s.line);
        for (const a of alts) if (matchChoice(v, a.choices, s.line)) return yield* execList(a.body, sc, P);
        throw new VErr('nenhum when do case bateu com ' + vdesc(v) + '. Use "when others".', s.line);
      }
      case 'for': {
        const r = evalRange(s.rg, sc, P); const inner = new Scope(sc); const ref = { v: r.l };
        inner.map.set(s.v, { kind: 'const', get val() { return r.en ? { en: r.en, i: ref.v } : ref.v; } });
        const step = r.dir === 'to' ? 1 : -1;
        for (ref.v = r.l; r.dir === 'to' ? ref.v <= r.r : ref.v >= r.r; ref.v += step) {
          const res = yield* execList(s.body, inner, P);
          if (res === 'exit') break; if (res === 'next') continue; if (res) return res;
        }
        return null;
      }
      case 'while': case 'loop': {
        for (;;) {
          if (s.k === 'while' && !cond(s.cond, sc, P, 'a condição do while')) break;
          const res = yield* execList(s.body, sc, P);
          if (res === 'exit') break; if (res === 'next') continue; if (res) return res;
        }
        return null;
      }
      case 'exit': case 'next': if (!s.cond || cond(s.cond, sc, P)) return s.k; return null;
      case 'wait': {
        if (P.sens) throw new VErr('um process com lista de sensibilidade (os sinais entre parênteses) não pode ter wait. Tire a lista ou tire o wait.', s.line);
        const w = { on: null, until: s.until, sc, dur: null };
        if (s.on) w.on = new Set(s.on.map(n => { const sg = sigOf(n, sc); if (!sg) throw new VErr('wait on precisa de signals.', s.line); return sg; }));
        else if (s.until) { const rd = new Set(); evalE(s.until, sc, { reads: rd }); w.on = rd; }
        if (s.dur) { const d = evalE(s.dur, sc, P); if (!isTime(d)) throw new VErr('wait for precisa de tempo com unidade, como "wait for 10 ns;".', s.line); w.dur = d.fs; }
        if (!w.on && w.dur === null) w.forever = true;
        yield w;
        return null;
      }
      case 'assert': {
        const ok = cond(s.cond, sc, P, 'a condição do assert');
        if (!ok) { const m = s.msg ? strOf(evalE(s.msg, sc, P), s.line) : 'Assertion violation.'; msgs.push({ t: now, sev: s.sev, text: m, line: s.line, file: P.file }); if (s.sev === 'failure') { stopReason = 'failure'; throw STOP; } }
        return null;
      }
      case 'report': { msgs.push({ t: now, sev: s.sev, text: strOf(evalE(s.msg, sc, P), s.line), line: s.line, file: P.file, report: true }); if (s.sev === 'failure') { stopReason = 'failure'; throw STOP; } return null; }
      case 'null': return null;
      case 'pcall': if (/(^|\.)(stop|finish)$/.test(s.name)) { stopReason = 'stop'; throw STOP; } throw new VErr('procedure "' + s.name + '" não suportada.', s.line);
    }
    throw new VErr('comando não suportado.', s.line);
  }
  const STOP = { stop: true };
  function strOf(v, line) { if (isStr(v)) return v.str; if (typeof v === 'string') return v; if (isVec(v)) return v.vec.join(''); throw new VErr('report precisa de texto. Para números use integer\'image(x).', line); }

  /* ---------- agendamento ---------- */
  function driverOf(P, sig) {
    let d = sig.drivers.get(P.id);
    if (!d) { d = { P, sig, cur: clone(sig.value), pend: [] }; sig.drivers.set(P.id, d); }
    return d;
  }
  function schedule(P, sig, idx, els, line) {
    const d = driverOf(P, sig);
    let t0 = null;
    // valor projetado antes de descartar o que estava pendente: y(0) <= ... ; y(1) <= ... no mesmo process
    const projected = d.pend.length ? d.pend[d.pend.length - 1].v : d.cur;
    cover(d, idx, line);
    els.forEach((el, k) => {
      let delay = 0; if (el.after) { if (!isTime(el.after)) throw new VErr('after precisa de tempo com unidade, como "after 10 ns".', line); delay = el.after.fs; }
      if (delay < 0) throw new VErr('atraso negativo no after.', line);
      const t = now + delay;
      if (k === 0) { d.pend = d.pend.filter(tr => tr.t < t && !(tr.t === now && delay === 0)); t0 = t; }
      // valor projetado: aplica o índice sobre o último valor previsto do driver
      const baseV = k === 0 ? projected : d.pend[d.pend.length - 1].v;
      const full = setAtPath(baseV, idx, el.v, line);
      d.pend.push({ t, v: full, delta: delay === 0 });
      if (delay === 0) deltaDrv.add(d); else hpush(t, { drv: d });
    });
  }

  function cover(d, idx, line) {
    if (!idx.length) { d.full = true; return; }
    const whole = d.cur; if (!whole || !(whole.vec || whole.arr)) return;
    const s = idx[0]; d.mask = d.mask || new Set();
    if (s.i !== undefined) d.mask.add(vIdx(whole, s.i, line));
    else { const p = vIdx(whole, s.l, line), n = Math.abs(s.l - s.r) + 1; for (let j = 0; j < n; j++) d.mask.add(p + j); }
  }
  const covers = (d, i) => d.full || !d.mask || d.mask.has(i);

  /* ---------- elaboração ---------- */
  let pid = 0;
  function mkProcess(name, sc, body, sens, decls, file, line) {
    const P = { id: ++pid, name, sc: null, sens, file, line, gen: null, wait: null, token: 0 };
    const psc = new Scope(sc); P.sc = psc;
    declare(decls || [], psc, P);
    P.body = body;
    procs.push(P);
    return P;
  }
  function* procLoop(P) {
    if (!P.sens && !P.body.some(hasWait)) throw new VErr('o process' + (P.name && !/^process@/.test(P.name) ? ' "' + P.name + '"' : '') + ' não tem wait nem lista de sensibilidade, então rodaria para sempre sem o tempo andar. Coloque a lista, como process(clk), ou um wait.', P.line, P.file);
    for (;;) {
      yield* execList(P.body, P.sc, P);
      if (P.sens) yield { on: P.sensSet, until: null, dur: null, sc: P.sc };
      else if (!P.body.some(hasWait)) throw new VErr('o process' + (P.name ? ' "' + P.name + '"' : '') + ' não tem wait nem lista de sensibilidade, então rodaria para sempre sem o tempo andar.', P.line);
    }
  }
  function hasWait(s) { if (s.k === 'wait') return true; if (s.arms) return s.arms.some(a => a.body.some(hasWait)) || (s.els || []).some(hasWait); if (s.alts) return s.alts.some(a => a.body.some(hasWait)); if (s.body) return s.body.some(hasWait); return false; }
  function readsOf(node, sc, set) {
    if (!node || typeof node !== 'object') return;
    if (node.k === 'name' && !node.prefix) { const d = lookupName(node, sc); if (d && d.kind === 'sig') set.add(d.sig); return; }
    if (Array.isArray(node)) { node.forEach(n => readsOf(n, sc, set)); return; }
    for (const k in node) { if (k === 'line' || k === 'fn' && node.k === 'call' && node.fn.k === 'name' && !lookupName(node.fn, sc)) continue; const v = node[k]; if (v && typeof v === 'object') readsOf(v, sc, set); }
  }

  function elaborate(entName, path, sc0, gvals, pbind, instLine) {
    const ent = ents[entName], arch = archs[entName];
    const sc = new Scope(sc0, path);
    // generics
    ent.generics.forEach(g => {
      const ty = resolveType(g.type, sc);
      let v = gvals && gvals.has(g.name) ? gvals.get(g.name) : g.def ? evalE(g.def, sc) : null;
      if (v === null) throw new VErr('o generic "' + g.raw + '" não tem valor. Dê um valor padrão (:=) ou passe no generic map.', g.line, ent.file);
      sc.map.set(g.name, { kind: 'const', val: coerce(v, ty, g.line, 'o generic "' + g.raw + '"'), type: ty });
    });
    // portas
    ent.ports.forEach(p => {
      const ty = resolveType(p.type, sc);
      const b = pbind && pbind.get(p.name);
      if (b && b.sig) {
        const s = b.sig;
        if (ty.kind !== s.type.kind || (ty.kind === 'vec' && ty.len !== s.type.len) || (ty.kind === 'enum' && ty.name !== s.type.name)) throw new VErr('no port map, o pino "' + p.raw + '" é ' + tname(ty) + ', mas o fio "' + s.name + '" é ' + tname(s.type) + '. Os tipos e tamanhos precisam ser iguais.', b.line, b.file);
        sc.map.set(p.name, { kind: 'sig', sig: s, raw: p.raw, mode: p.mode, port: true });
        if (p.mode === 'in') s.readOnlyFor = s.readOnlyFor || new Set();
      } else {
        let init = defaultVal(ty, p.line); if (p.def) init = coerce(evalE(p.def, sc), ty, p.line);
        if (b && b.val !== undefined) init = coerce(b.val, ty, b.line, 'o pino ' + p.raw);
        if (init === null) throw new VErr('o pino "' + p.raw + '" precisa de tamanho.', p.line, ent.file);
        const s = new Signal(p.raw, (path ? path + '.' : '') + p.raw, ty, init, !path);
        sc.map.set(p.name, { kind: 'sig', sig: s, raw: p.raw, mode: p.mode, port: true });
      }
    });
    // proteção: escrever em pino in
    sc.inPorts = new Set(ent.ports.filter(p => p.mode === 'in').map(p => p.name));
    declare(arch.decls, sc, null);
    arch.stmts.forEach((st, k) => {
      const where = (path ? path + '.' : '') + (st.label || '');
      if (st.k === 'process') {
        const P = mkProcess(st.labelRaw || 'process@' + st.line, sc, st.body, st.sens, st.decls, arch.file, st.line);
        if (st.sens === 'all') { const set = new Set(); readsOf(st.body, P.sc, set); P.sens = [...set]; P.sensSet = set; }
        else if (st.sens) { P.sensSet = new Set(st.sens.map(n => { const s = sigOf(n.k === 'call' ? n.fn : n, sc); if (!s) throw new VErr('na lista de sensibilidade, "' + (n.raw || '?') + '" não é um signal declarado.', st.line, arch.file); return s; })); }
        guardInWrites(st.body, sc, arch.file);
        return;
      }
      if (st.k === 'cassign' || st.k === 'cselect') {
        let body;
        if (st.k === 'cassign') {
          const mk = w => ({ k: 'sassign', target: st.target, wave: w, line: st.line });
          if (!st.branches.length) body = [mk(st.last)];
          else body = [{ k: 'if', arms: st.branches.map(b => ({ cond: b.cond, body: [mk(b.wave)] })), els: st.last ? [mk(st.last)] : null, line: st.line }];
        } else body = [{ k: 'case', sel: st.sel, alts: st.alts.map(a => ({ choices: a.choices, body: [{ k: 'sassign', target: st.target, wave: a.wave, line: st.line }] })), line: st.line }];
        const P = mkProcess(st.label || 'atribuição linha ' + st.line, sc, body, true, [], arch.file, st.line);
        const set = new Set(); readsOf(body.map(b => b.k === 'sassign' ? b.wave : b.k === 'if' ? b.arms.map(a => [a.cond, a.body[0].wave]).concat(b.els ? [b.els[0].wave] : []) : [b.sel, b.alts.map(a => [a.choices, a.body[0].wave])]), sc, set);
        readsOf(st.target.k === 'call' ? st.target.args : [], sc, set);
        P.sens = [...set]; P.sensSet = set;
        guardInWrites(body, sc, arch.file);
        return;
      }
      if (st.k === 'cassert') {
        const P = mkProcess('assert linha ' + st.line, sc, [Object.assign({}, st, { k: 'assert' })], true, [], arch.file, st.line);
        const set = new Set(); readsOf(st.cond, sc, set); P.sens = [...set]; P.sensSet = set; return;
      }
      if (st.k === 'inst') {
        if (!ents[st.comp]) throw new VErr('não existe entity chamada "' + st.compRaw + '". O nome no port map precisa ser igual ao da entity do design.', st.line, arch.file);
        if (!st.direct) {
          const cd = scopeLookup(sc, st.comp);
          if (!cd || cd.kind !== 'component') throw new VErr('"' + st.compRaw + '" é usado aqui, mas não foi declarado como component na architecture (antes do begin). Ou use "entity work.' + st.compRaw + '".', st.line, arch.file);
          // confere o component com a entity
          const e2 = ents[st.comp]; const cp = cd.decl.ports;
          e2.ports.forEach(p => { const q = cp.find(x => x.name === p.name); if (!q) throw new VErr('o component "' + cd.decl.raw + '" não tem o pino "' + p.raw + '", que existe na entity. Copie o port da entity igualzinho.', cd.decl.line, arch.file); if (q.mode !== p.mode) throw new VErr('no component, o pino "' + p.raw + '" é ' + q.mode + ', mas na entity é ' + p.mode + '.', q.line, arch.file); });
          cp.forEach(q => { if (!e2.ports.find(p => p.name === q.name)) throw new VErr('o component tem o pino "' + q.raw + '", que não existe na entity "' + e2.raw + '".', q.line, arch.file); });
        }
        const e2 = ents[st.comp];
        const gv = new Map();
        st.gmap.forEach((a, i) => { const g = a.formal ? e2.generics.find(x => x.name === a.formal) : e2.generics[i]; if (!g) throw new VErr('o generic "' + (a.formalRaw || i + 1) + '" não existe em "' + e2.raw + '".', a.line, arch.file); gv.set(g.name, evalE(a.actual, sc)); });
        const pb = new Map();
        st.pmap.forEach((a, i) => {
          const p = a.formal ? e2.ports.find(x => x.name === a.formal) : e2.ports[i];
          if (!p) throw new VErr(a.formal ? 'o pino "' + a.formalRaw + '" não existe na entity "' + e2.raw + '".' : 'o port map tem mais ligações do que pinos.', a.line, arch.file);
          if (pb.has(p.name)) throw new VErr('o pino "' + p.raw + '" foi ligado duas vezes no port map.', a.line, arch.file);
          if (a.actual.k === 'open') { pb.set(p.name, {}); return; }
          const s = a.actual.k === 'name' ? sigOf(a.actual, sc) : null;
          if (s) pb.set(p.name, { sig: s, line: a.line, file: arch.file });
          else if (a.actual.k === 'name' && !lookupName(a.actual, sc)) throw new VErr('"' + a.actual.raw + '" não foi declarado. Declare o fio com signal antes do begin.', a.line, arch.file);
          else if (p.mode === 'in') pb.set(p.name, { val: evalE(a.actual, sc), line: a.line });
          else throw new VErr('a saída "' + p.raw + '" precisa ser ligada a um signal.', a.line, arch.file);
        });
        e2.ports.forEach(p => { if (!pb.has(p.name) && p.mode === 'in' && !p.def) throw new VErr('o pino de entrada "' + p.raw + '" ficou sem ligação no port map.', st.line, arch.file); });
        elaborate(st.comp, (path ? path + '.' : '') + st.labelRaw, null, gv, pb, st.line);
      }
    });
  }
  function guardInWrites(body, sc, file) {
    const walk = list => list.forEach(s => {
      if (s.k === 'sassign') { let t = s.target; while (t.k === 'call') t = t.fn; if (sc.inPorts && sc.inPorts.has(t.name)) throw new VErr('"' + t.raw + '" é uma entrada (in) do circuito. Entrada não pode receber valor aqui dentro.', s.line, file); }
      if (s.arms) { s.arms.forEach(a => walk(a.body)); if (s.els) walk(s.els); }
      if (s.alts) s.alts.forEach(a => walk(a.body));
      if (s.body) walk(s.body);
    });
    walk(body);
  }

  elaborate(topName, '', null, null, null, 0);

  /* ---------- laço principal ---------- */
  function resume(P) {
    try {
      const r = P.gen.next();
      if (r.done) { P.wait = { forever: true }; return; }
      const w = r.value; P.wait = w; P.token++;
      if (w.dur !== null && w.dur !== undefined) { const tok = P.token; hpush(now + w.dur, { proc: P, tok }); }
    } catch (e) {
      if (e === STOP) throw e;
      if (e instanceof VErr) { if (!e.file) e.file = P.file; throw e; }
      throw e;
    }
  }
  function record(s) { const h = s.hist; const last = h[h.length - 1]; if (last.t === now) { last.v = clone(s.value); if (h.length > 1 && same(h[h.length - 2].v, last.v)) h.pop(); } else if (!same(last.v, s.value)) h.push({ t: now, v: clone(s.value) }); }

  /* Roda os eventos até o instante "limite" (em fs). */
  function settle(limit) {
    let deltas = 0;
    for (;;) {
      if (stopReason) break;
      let toRun = new Set();
      const changed = new Set();
      const timeouts = [];
      if (deltaDrv.size) {
        deltas++;
        if (deltas > 5000) throw new VErr('o circuito ficou mudando sem parar no mesmo instante (laço combinacional). Confira se um sinal depende dele mesmo sem clock.', 0);
        const ds = deltaDrv; deltaDrv = new Set();
        ds.forEach(d => { while (d.pend.length && d.pend[0].t <= now) { d.cur = d.pend.shift().v; changed.add(d.sig); } });
      } else {
        if (!heap.length) break;
        const nt = heap[0].t;
        if (nt > limit) break;
        now = nt; deltas = 0;
        while (heap.length && heap[0].t === nt) {
          const { item } = hpop();
          if (item.drv) { const d = item.drv; while (d.pend.length && d.pend[0].t <= now) { d.cur = d.pend.shift().v; changed.add(d.sig); } }
          else if (item.proc && item.proc.token === item.tok) timeouts.push(item.proc);
        }
      }
      cycle++;
      const events = new Set();
      changed.forEach(s => {
        let nv;
        if (s.drivers.size === 1) nv = s.drivers.values().next().value.cur;
        else {
          const ds = [...s.drivers.values()], vals = ds.map(d => d.cur);
          if (isVec(vals[0])) nv = mkVec(s.value.vec.map((c, i) => { const own = ds.filter(d => covers(d, i)); return own.length ? resolve(own.map(d => d.cur.vec[i])) : c; }), vals[0].kind, vals[0].left, vals[0].dir);
          else if (isArr(vals[0]) && s.value.arr.every((c, i) => ds.filter(d => covers(d, i)).length < 2)) nv = { ...s.value, arr: s.value.arr.map((c, i) => { const own = ds.find(d => covers(d, i)); return own ? own.cur.arr[i] : c; }) };
          else if (typeof vals[0] === 'string' && (s.type.kind === 'logic')) nv = resolve(vals);
          else throw new VErr('o sinal "' + s.name + '" recebe valor em dois lugares diferentes (dois process ou atribuições). Cada sinal deve ser atribuído em um lugar só.', 0);
        }
        if (!same(nv, s.value)) { s.prev = s.value; s.value = nv; s.evCycle = cycle; events.add(s); record(s); }
      });
      procs.forEach(P => {
        const w = P.wait; if (!w || w.forever) return;
        let hit = false;
        if (w.on) for (const s of w.on) if (events.has(s)) { hit = true; break; }
        if (hit && w.until) { if (!cond(w.until, w.sc, P, 'a condição do wait until')) hit = false; }
        if (hit) toRun.add(P);
      });
      timeouts.forEach(P => toRun.add(P));
      toRun.forEach(P => resume(P));
      if (stopReason) break;
    }
  }
  function start() { procs.forEach(P => { P.gen = procLoop(P); }); procs.forEach(P => resume(P)); }
  const guard = fn => { try { fn(); } catch (e) { if (e !== STOP) throw e; } };

  /* ---------- sessão: a placa fica ligada e as entradas mudam ao longo do tempo ---------- */
  if (opts.session) {
    const byPath = new Map(signals.map(s => [s.path, s]));
    const inputs = opts.inputs || {};
    for (const path in inputs) { const s = byPath.get(path); if (!s) continue; s.value = fromBits(inputs[path], s); s.prev = s.value; s.init = clone(s.value); s.hist = [{ t: 0, v: clone(s.value) }]; }
    const ext = new Map();
    const ExtP = { id: 0 };
    function fromBits(bits, s) { return isVec(s.value) ? mkVec(bits.split(''), s.value.kind, s.value.left, s.value.dir) : bits; }
    function put(path, bits) {
      const s = byPath.get(path); if (!s) return;
      let d = ext.get(path); if (!d) { d = driverOf(ExtP, s); ext.set(path, d); }
      d.pend = [{ t: now, v: fromBits(bits, s), delta: true }]; deltaDrv.add(d);
    }
    // o histórico só serve para ondas; na sessão guarda o valor atual, para a memória não crescer
    const trim = () => { if (msgs.length > 50) msgs.splice(0, msgs.length - 50); signals.forEach(s => { if (s.hist.length > 1) s.hist = [s.hist[s.hist.length - 1]]; }); };
    function advance(fsTime) { const t = now + fsTime; settle(t); now = t; }
    guard(() => { start(); advance(1e6); });
    return {
      msgs, signals,
      get now() { return now; },
      get stopped() { return stopReason; },
      /* muda várias entradas no mesmo instante: { caminho: "0101" } */
      poke(changes) { steps = 0; guard(() => { for (const p in changes) put(p, changes[p]); advance(1e6); }); trim(); },
      /* n ciclos de um clock de 50 MHz (período de 20 ns) */
      clock(paths, n) { steps = 0; guard(() => { for (let i = 0; i < n && !stopReason; i++) { for (const p of paths) put(p, '1'); advance(1e7); for (const p of paths) put(p, '0'); advance(1e7); steps = 0; } }); trim(); },
      read(path) { const s = byPath.get(path); return s ? fmtVal(s.value) : null; },
      signal: path => byPath.get(path),
    };
  }

  let result = null;
  guard(() => { start(); settle(maxFs); if (!stopReason && heap.length) { stopReason = 'tempo'; now = maxFs; } });
  const endFs = now;
  const shown = signals.filter(s => s.type.kind !== 'array' && s.type.kind !== 'string');
  result = {
    end: endFs, stopReason, msgs,
    signals: shown.map(s => ({ name: s.name, path: s.path, top: s.top, type: s.type, kind: s.type.kind, hist: s.hist, fmt: v => fmtVal(v) })),
    top: ents[topName].raw
  };
  return result;
}

function fmtTime(fs) {
  if (fs === 0) return '0 ns';
  const u = [['sec', 1e15], ['ms', 1e12], ['us', 1e9], ['ns', 1e6], ['ps', 1e3], ['fs', 1]];
  for (const [n, f] of u) if (fs % f === 0 && Math.abs(fs) >= f) return (fs / f) + ' ' + n;
  return (fs / 1e6) + ' ns';
}
function fmtVal(v) {
  if (isVec(v)) return v.vec.join('');
  if (isEnum(v)) return v.en.lits[v.i].raw;
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (isTime(v)) return fmtTime(v.fs);
  if (isStr(v)) return v.str;
  return String(v);
}

export { run, fmtTime, fmtVal, VErr, lex };
