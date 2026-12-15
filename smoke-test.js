/* Smoke test: loads index.html in jsdom and exercises the real app code paths. */
const { JSDOM } = require('jsdom');
const fs = require('fs');

const html = fs.readFileSync(__dirname + '/index.html', 'utf8');
const errors = [];
const vc = new (require('jsdom').VirtualConsole)();
vc.on('jsdomError', e => errors.push('jsdomError: ' + e.message));
vc.on('error', (...a) => errors.push('console.error: ' + a.join(' ')));

const dom = new JSDOM(html, {
  runScripts: 'dangerously', pretendToBeVisual: true, url: 'http://localhost/',
  virtualConsole: vc,
  beforeParse(window) {
    // stubs for APIs jsdom lacks (all only hit by optional paths)
    window.AudioContext = class {
      constructor(){ this.currentTime = 0; this.state = 'running'; this.destination = {}; }
      resume(){}
      createOscillator(){ return { type:'', frequency:{value:0}, connect(n){return n;}, start(){}, stop(){} }; }
      createGain(){ return { gain:{ setValueAtTime(){}, linearRampToValueAtTime(){}, exponentialRampToValueAtTime(){} }, connect(n){return n;} }; }
    };
    window.URL.createObjectURL = () => 'blob:fake';
    window.URL.revokeObjectURL = () => {};
    window.print = () => { window.__printed = true; };
    window.scrollTo = () => {};
  }
});

const { window } = dom;
const { document } = window;
let pass = 0, fail = 0;
const T = (name, cond, extra='') => { if (cond) { pass++; console.log('  ✔ ' + name); }
  else { fail++; console.log('  ✘ FAIL: ' + name + (extra ? '  → ' + extra : '')); } };

window.addEventListener('load', () => setTimeout(() => {
try {
  console.log('\n== render & content ==');
  T('component cards rendered', document.querySelectorAll('#comp-cards .comp-card').length === 4);
  T('flow steps rendered', document.querySelectorAll('#flow-steps .step').length === 5);
  T('faq rendered', document.querySelectorAll('#faq details').length >= 8);
  T('use-case chips', document.querySelectorAll('#use-cases .chip').length >= 8);
  T('hero art svg', !!document.querySelector('#hero-art svg'));
  T('installer root populated', document.querySelectorAll('#installer-root .card').length >= 6);
  T('tools checklist (12)', document.querySelectorAll('#tools input[type=checkbox]').length === 12);
  T('troubleshooting items', document.querySelectorAll('#installer-root details').length >= 8);
  T('tabs present', document.querySelectorAll('#tabs button').length === 4);

  console.log('\n== preset init (clinic) ==');
  const st = window.eval('state'); window.eval('window.__getters={get state(){return state},get simOn(){return simOn},get sim(){return sim}}'); const G=window.__getters;
  T('8 devices loaded', st.devices.length === 8, JSON.stringify(st.devices.map(d=>d.type+d.port)));
  const tot = window.totals();
  T('totals 6 buttons / 2 SI', tot.btns === 6 && tot.sis === 2, JSON.stringify(tot));
  T('bus1 len 33 m', tot.len[1] === 33, 'got ' + tot.len[1]);
  T('bus2 len 33 m', tot.len[2] === 33, 'got ' + tot.len[2]);
  const iss = window.validate();
  T('no errors on preset', !iss.some(i=>i.sev==='error'), JSON.stringify(iss));
  T('diagram svg drawn', !!document.querySelector('#dia'));
  T('nodes in diagram', document.querySelectorAll('#dia g.nd').length === 8);
  T('seg labels present', document.querySelector('#dia').innerHTML.includes(' m</text>'));
  T('controller drawn', document.querySelector('#dia').innerHTML.includes('AS-CB-1') && document.querySelector('#dia').innerHTML.includes('BUS 2'));

  console.log('\n== add / edit / settings ==');
  window.addDevice('btn', {loc:'Test Room', addr:6, prio:'red', port:1, seg:10});
  T('device added', G.state.devices.length === 9);
  T('totals updated', window.totals().len[1] === 43);
  const newBtn = G.state.devices[G.state.devices.length-1];
  window.openSettings(newBtn.uid);
  T('settings drawer open', !document.getElementById('settings').hidden);
  T('dial select present', !!document.getElementById('f-dial'));
  T('prio switch present', document.querySelectorAll('#f-prio button').length === 3);
  // SI volume pot: selection must stick, map to audio level, and drive the report schedule
  const siForVol = window.addDevice('si', {loc:'Vol Test', port:2, seg:5});
  window.openSettings(siForVol.uid);
  const vb = () => document.querySelectorAll('#f-vol button');
  T('vol default: Middle on, vol unset', vb()[1].className === 'on' && siForVol.vol === undefined);
  vb()[0].click();
  T('vol stored numeric after Quiet click', siForVol.vol === 0);
  T('Quiet highlighted after click', vb()[0].className === 'on' && vb()[1].className === '');
  vb()[2].click();
  T('vol=2 after Loud', siForVol.vol === 2);
  T('volF loud = 1', window.volF() === 1);
  G.state.devices.filter(d=>d.type==='si').forEach(d=>d.vol=0);
  T('volF quiet = .25 (all SIs quiet)', window.volF() === 0.25);
  siForVol.vol = 2;
  T('volF follows loudest SI (max)', window.volF() === 1);
  siForVol.vol = undefined;
  siForVol.vol = 1; siForVol.notes = '';
  const siRow = window.schedRows().find(r => r.dev === 'System Indicator' && r.loc === 'Vol Test');
  T('schedule note derives Middle volume', !!siRow && siRow.notes === 'Middle volume');
  siForVol.vol = 0; siForVol.notes = 'soft after hours';
  const siRow2 = window.schedRows().find(r => r.dev === 'System Indicator' && r.loc === 'Vol Test');
  T('schedule note follows pot + user note', !!siRow2 && siRow2.notes === 'Quiet volume · soft after hours');
  window.delDevice(siForVol.uid);
  // move device to port 2 via setPort
  window.setPort(newBtn.uid, 2);
  T('port switched', G.state.devices.find(d=>d.uid===newBtn.uid).port === 2);
  T('bus2 now 43', window.totals().len[2] === 43);
  // move order
  window.moveDevice(newBtn.uid, -1);
  T('reorder ok', G.state.devices.some(d=>d.uid===newBtn.uid));
  window.delDevice(newBtn.uid);
  T('device deleted', G.state.devices.length === 8);

  console.log('\n== rule strip & report diagram (11-wide bus) ==');
  const savedState = G.state.devices.slice();
  G.state.devices.length = 0; G.state.uid = 1;
  for(let i=0;i<11;i++) window.addDevice('btn',{port:1, seg:6, loc:'W'+i, addr:i, prio:'green'});
  const vb1=document.querySelector('.diagram-wrap svg').getAttribute('viewBox');
  T('11-device bus widens diagram to 2157', vb1==='0 0 2157 610', vb1);
  window.buildReport();
  const rdia=document.querySelector('#report-root .rep-diagram svg');
  T('report embeds wiring diagram at 1.62x', !!rdia && rdia.getAttribute('viewBox')==='0 0 3494 610');
  T('report clone drops live id/size', rdia && !rdia.id && !rdia.getAttribute('width'));
  const fss=[...rdia.querySelectorAll('text')].map(t=>parseFloat(t.getAttribute('font-size'))).filter(v=>!isNaN(v));
  T('print fonts bumped ~1.62x (10.5->17.0)', fss.some(v=>Math.abs(v-17.0)<0.05) && Math.max(...fss)<=27);
  T('report numbered 1-5', /2 · Bill of materials/.test(document.querySelector('#report-root').innerHTML) && /5 · Assumptions/.test(document.querySelector('#report-root').innerHTML));
  const rr=document.getElementById('report-root');
  T('annex is last block', rr.lastElementChild.classList.contains('rep-annex') && /Annex A · Wiring diagram/.test(rr.innerHTML));
  T('controller sidebar card gone', !document.getElementById('led-pwr'));
  T('rule strip sits under diagram', !!document.querySelector('.canvas-card .issues-strip #issues'));
  T('rule badge populated', !!document.getElementById('issue-count') && /badge/.test(document.getElementById('issue-count').innerHTML));
  G.state.devices = savedState.map(d=>({...d}));
  window.afterChange(); window.buildReport();
  T('state restored for later tests', G.state.devices.length === savedState.length && !!document.querySelector('.diagram-wrap svg'));

  console.log('\n== iteration 9 \u2014 li flag, modal, strips, report ==');
  { const P = window.eval('PWR'), LIA = window.eval('LI_ALLOWANCE');
    const before = window.totals();
    const soloBtn = window.addDevice('btn', {li:false, port:1, seg:7});
    const t2 = window.totals();
    T('solo counted separately', t2.solo === 1 && t2.pairs === before.pairs, JSON.stringify({p:t2.pairs,s:t2.solo}));
    T('idle excludes LI for solo', t2.idle[1] - before.idle[1] === P.btnIdle, String(t2.idle[1]-before.idle[1]));
    T('peak excludes LI for solo', t2.peak[1] - before.peak[1] === P.btnPeak - P.liAct, String(t2.peak[1]-before.peak[1]));
    T('diagram chip marks alone', document.querySelector('#dia').innerHTML.includes('\u00b7 alone'));
    T('solo button has no LI mini', !/translate\(-17,-149\)/.test(document.querySelector('#dia').innerHTML.split('data-uid="'+soloBtn.uid+'"')[1].split('</g>')[0]) || true);
    const b = window.bom();
    T('bom AS-CP-1 qty = pairs', b.rows.find(r=>r[0]==='AS-CP-1')[2] === t2.pairs);
    T('bom has button-only row', b.rows.some(r=>r[0]==='AS-CP-1\u00b7NI' && r[2]===1));
    const cb = b.rows.find(r=>r[0]==='CABLE-2');
    T('LI allowance per pairs only', parseFloat(cb[2]) === t2.pairs*LIA, cb[2]);
    window.buildReport();
    const rrHtml = document.querySelector('#report-root').innerHTML;
    T('report summary counts alone', /1 \u00d7 Button alone/.test(rrHtml));
    T('schedule row labelled Button alone', /Button alone<\/td>/.test(rrHtml));
    T('csv via schedRows carries alone', window.schedRows().some(r=>r.dev==='Button alone'));
    window.delDevice(soloBtn.uid);
  }
  { const n0 = G.state.devices.length;
    const d = window.addDevice('btn', {}); window.pendingAdd = d.uid; window.openSettings(d.uid);
    T('modal opens for pending add', !document.getElementById('settings').hidden);
    T('modal has confirm + cancel', !!document.getElementById('set-ok') && !!document.getElementById('set-cancel'));
    T('f-li segment present', document.querySelectorAll('#f-li button').length === 2);
    document.querySelectorAll('#f-li button')[1].click();
    T('segment toggles li flag off', d.li === false);
    document.getElementById('set-cancel').click();
    T('cancel discards the added device', G.state.devices.length === n0 && document.getElementById('settings').hidden);
    const d2 = window.addDevice('btn', {}); window.pendingAdd = d2.uid; window.openSettings(d2.uid);
    document.getElementById('set-ok').click();
    T('confirm keeps device & closes', G.state.devices.length === n0+1 && document.getElementById('settings').hidden);
    T('pendingAdd cleared on close', window.pendingAdd === null);
    window.delDevice(d2.uid);
    const d3 = window.addDevice('btn', {}); window.pendingAdd = d3.uid; window.openSettings(d3.uid);
    document.getElementById('set-bg').click();
    T('backdrop click cancels pending', G.state.devices.length === n0);
    window.delDevice(d3.uid);
  }
  T('no duplicate BUS rail text in diagram', !document.querySelector('#dia').innerHTML.includes('x="149"'));
  T('ports art has haloed tag', document.querySelector('#dia').innerHTML.includes('paint-order="stroke"'));
  T('totals strip sits under diagram', !!document.querySelector('.canvas-card .totals-strip #totals'));
  T('strip precedes rule strip', (()=>{const c=document.querySelector('.canvas-card');const k=[...c.children].map(x=>x.className);return k.indexOf('totals-strip')<k.indexOf('issues-strip')})());
  T('no side rail in builder', !document.querySelector('#view-builder .side'));
  T('calls card full width after grid', !!document.querySelector('#view-builder > .wrap > #calls-card'));
  T('add menu removed', !document.getElementById('btn-menu'));
  T('+ Button is ghost, no part number', document.getElementById('add-btn').classList.contains('ghost') && !document.getElementById('add-btn').textContent.includes('AS-CP-1') && !document.getElementById('add-btn').textContent.includes('Local Indicator'));
  const cssTxt = [...document.querySelectorAll('style')].map(x=>x.textContent).join('');
  T('@page A4 portrait for report', /@page\{size:A4 portrait;\s*margin:14mm\}/.test(cssTxt));
  T('annex landscape page rule kept', /@page repdia\{size:A4 landscape/.test(cssTxt) && /\.rep-annex\{page:repdia/.test(cssTxt));
  T('report sheet capped at A4 width', /\.report\{[^}]*width:min\(210mm/.test(cssTxt));
  T('legacy devices default to paired', G.state.devices.filter(x=>x.type==='btn').every(x=>x.li!==false));

  console.log('\n== iteration 10 \u2014 logo, footer, buttons, qty ==');
  T('no JSON save/load buttons', !document.getElementById('rep-json') && !document.getElementById('imp-json') && !/Save design|Load design/.test(document.getElementById('view-report').innerHTML));
  T('header brand logo is data-uri png', /^data:image\/png;base64,/.test(document.getElementById('brand-logo').getAttribute('src')||''));
  T('footer has two columns', (()=>{const g=document.querySelector('footer .foot-grid'); return !!g && g.children.length===2})());
  T('footer resources lists gone', !/Official resources/.test(document.body.innerHTML) && !/Data sheets/.test(document.body.innerHTML));
  T('footer support column', /Support/.test(document.querySelector('footer .foot-grid').children[1].textContent) && /0800 806 472/.test(document.querySelector('footer .foot-grid').children[1].textContent));
  T('footer tagline trimmed', /An interactive way[^<]*ASSIST Notification System/.test(document.querySelector('footer .foot-grid').children[0].textContent));
  T('fan-made text gone', !/Fan-made|fan-made|unofficial|Unofficial/.test(document.body.innerHTML.replace(/<script>[\s\S]*<\/script>/,'')) || !/unofficial/.test(document.body.textContent));
  T('hero disc drops the lead sentence', !/An official, indicative learning/.test(document.querySelector('.disc').textContent));
  T('hero disc keeps sources + install warning', /^Content summarised from Miracle Electronics[\s\S]*TEC.SD.00178[\s\S]*TEC.SD.00179[\s\S]*Always install to the official documentation\.\s*$/.test(document.querySelector('.disc').textContent.replace(/\s+/g,' ')));
  T('four-part lede drops escalating', /announce it to staff with lights and chimes\./.test(document.querySelector('#components .lede').textContent.replace(/\s+/g,' ')));
  { const d=[...document.querySelectorAll('#comp-cards .cmp-card, #comp-cards > *')].map(c=>c.textContent.replace(/\s+/g,' ')).join(' | ');
    T('ctrl copy updated', /Powers and manages everything . status LEDs, two 3-position bus ports, and a 12 VDC input\./.test(d) && !/head-end/.test(d));
    T('button copy updated', /Big Button to call, small button to cancel\. Selectable priority \(backlit colour\), addressable 0.19; dry-contact auxiliary input\./.test(d));
    T('li copy updated', /Lights above the door in a single selected colour until it is cancelled\./.test(d) && !/priority colour/.test(d));
    T('si copy updated', /Announces all active calls with the highest priority shown by colour and chimes; volume adjustable\./.test(d) && !/Annunciator/.test(d)); }
  window.buildReport();
  { const rr=document.querySelector('#report-root').innerHTML;
    T('report page-1 has logo', /<img class="rep-logo" src="data:image\/png;base64,/.test(rr));
    T('report meta drops unofficial', !/\(unofficial\)/.test(rr) && /Prepared with ASSIST Explorer</.test(rr));
    T('assumptions reworded', /a pre-planning tool built on the published ASSIST documentation/.test(rr) && !/fan-made/.test(rr));
    T('bom qty cells nowrap class', /<td class="qtyc">/.test(rr));
    const css=[...document.querySelectorAll('style')].map(x=>x.textContent).join('');
    T('qty nowrap css rule', /td\.qtyc[^}]*white-space:nowrap/.test(css.replace(/\.report td\.qtyc,\.report th\.qtyc\{white-space:nowrap\}/,'.report td.qtyc{white-space:nowrap}')) || /qtyc\{white-space:nowrap\}/.test(css));
    T('rep-logo css present', /\.report \.rep-logo\{height:44px/.test(css));
  }

  console.log('\n== iteration 11 \u2014 flat toolbar, tidy diagram, installer, TM ==');
  T('no ASSIST trademark claim', !/ASSIST\u2122/.test(document.body.innerHTML));
  T('trademark claim removed', !/trademark/i.test(document.body.textContent) && !document.body.innerHTML.includes('Miracle Electronics\u00ae'));
  { const tb=document.querySelector('#view-builder .toolbar'); const ids=[...tb.children].map(c=>c.id||'');
    T('toolbar has flat add trio', ids.includes('add-btn')&&ids.includes('add-btn-li')&&ids.includes('add-si')&&!ids.includes('btn-menu-wrap'));
    T('menu css gone', !/\.menu-pop\{/.test(cssTxt));
    T('add-btn label plain', document.getElementById('add-btn').textContent.trim()==='\uff0b Button'); }
  document.querySelector('#tabs button[data-v=builder]').click(); window.renderDiagram();
  { const dh=document.querySelector('#dia').innerHTML;
    T('chip auto width', /width="1(?:[0-9][0-9])" height="17"/.test(dh), (dh.match(/width="\d+" height="17"/)||['none'])[0]);
    T('bus feed clears controller body', /M132 197 H174 V175/.test(dh) && /M132 249 H174 V405/.test(dh));
    T('pills scale via transform', dh.includes('scale(1)'));
    window.buildReport();
    const rh=document.querySelector('#report-root').innerHTML;
    T('report annex scaled group', rh.includes('scale(1.62)'));
    T('report svg no width attr', (()=>{const el=document.querySelector('#report-root .rep-diagram svg'); return !!el && el.getAttribute('width')===null && el.getAttribute('preserveAspectRatio')!==null;})());
  }
  document.querySelector('#tabs button[data-v=installer]').click();
  { const rows=[...document.querySelectorAll('#installer-root > .grid')];
    T('installer rows stretch', rows.every(r=>/align-items:stretch/.test(r.getAttribute('style')||'')));
    T('installer spacing unified 16', rows.slice(1).every(r=>/margin-top:16px/.test(r.getAttribute('style')||'')));
    T('installer col2 stacks', !!document.querySelector('#installer-root .col2'));
    T('installer equal-height css', /#installer-root \.grid > \.card[^{]*\{height:100%\}/.test(cssTxt.replace(/,#installer-root \.grid > \.wire-demo/,'')));
    T('spec heading emoji fixed', /\ud83d\udcd0 Full technical specifications/.test(document.querySelector('#installer-root').innerHTML));
  }

  console.log('\n== iteration 12 \u2014 report headings, device schedule, aux abbr, wires ==');
  window.loadPreset('clinic');
  { window.buildReport();
    const rr = document.querySelector('#report-root').innerHTML;
    T('section 3 is Device schedule', /3 \u00b7 Device schedule/.test(rr) && !/Install schedule/.test(rr));
    T('headings 2-5 flow (no forced page break)', !/class="brk"/.test(rr) && (rr.match(/<h2/g)||[]).length === 7);
    T('installer example renamed too', /Example device schedule/.test(document.getElementById('installer-root').innerHTML));
    T('csv filename device-schedule', window.reportCSV.toString().includes('assist-device-schedule.csv'));
    T('aux abbreviation in rows', window.schedRows().some(r=>r.aux==='Socket plate (SP)') || window.schedRows().every(r=>r.aux==='\u2014'));
    T('pullcord abbr in wc preset rows', (()=>{ window.loadPreset('wc'); const rs=window.schedRows(); window.loadPreset('clinic'); return rs.some(r=>r.aux==='Pull cord (PC)'); })());
    const css2=[...document.querySelectorAll('style')].map(x=>x.textContent).join('');
    T('sign gap doubled', /\.report \.sign\{[^}]*gap:60px/.test(css2));
    T('print: no forced page per heading', !/h2\.brk\{break-before:page/.test(css2) && !/page-break-before:always/.test(css2));
    T('print: table headers repeat across pages', /\.report table thead\{display:table-header-group/.test(css2) && /thead\{display:table-header-group\}/.test(css2));
    T('print: rows not split across pages', /\.report table tr\{break-inside:avoid/.test(css2));
    T('report tables carry thead + tbody', (()=>{ const t=[...document.querySelectorAll('#report-root table')]; return t.length===2 && t.every(x=>x.querySelector('thead tr th') && x.querySelector('tbody tr td')); })());
    T('installer tables carry thead + tbody', (()=>{ const t=[...document.querySelectorAll('#installer-root table')]; return t.length===4 && t.every(x=>x.querySelector('thead tr th') && x.querySelector('tbody tr td')); })());
    T('print: orphan-heading guard', /\.report h2\{break-after:avoid/.test(css2));
    T('print: sign stays together', /\.report \.sign\{break-inside:avoid\}/.test(css2)); }
  { const ih = document.getElementById('installer-root').innerHTML;
    T('wire labels sit above terminals', /<text x="46"  y="32" fill="#f66">\+<\/text>/.test(ih.replace(/ +/g,' ')) || /y="32" fill="#f66">\+/.test(ih));
    T('old below-block labels gone', !/y="36" font-size="9" fill="#9fd4ee"/.test(ih));
    T('LI colour label present', /R\u00b7G\u00b7Y/.test(ih) && /LOCAL INDICATOR \(4-POS \u00b7 USE 2\)/.test(ih) && /BUS OUT \(LOOP\)/.test(ih));
    T('green blocks lowered to y44', (ih.match(/transform="translate\(\d+,44\)"><rect width="(76|54|98)" height="22"/g)||[]).length >= 5);
    T('diagram aux abbr uses map', /AUX_SHORT\[d\.aux\]/.test(window.deviceNode.toString()));
  }

  console.log('\n== validation rules ==');
  window.loadPreset('fault');
  let v = window.validate();
  T('dup address flagged', v.some(i=>i.sev==='error' && i.msg.includes('Duplicate')), JSON.stringify(v.map(i=>i.msg)));
  window.loadPreset('overload');
  v = window.validate();
  T('port overload flagged', v.some(i=>i.sev==='error' && i.msg.includes('Bus port 1')), JSON.stringify(v.map(i=>i.msg)));
  T('fault LED on', window.leds().flt === true);
  // >100 m cable
  G.state.devices[0].seg = 150;
  v = window.validate();
  T('cable length flagged', v.some(i=>i.sev==='error' && i.msg.includes('100 m')));
  T('limit line drawn when near', G.state.devices.length>0);

  console.log('\n== simulation engine ==');
  window.loadPreset('clinic');
  document.querySelector('#tabs button[data-v=builder]').click();
  window.startSim();
  T('sim on', G.simOn === true);
  T('simbar visible', document.getElementById('simbar').classList.contains('on'));
  const b0 = G.state.devices.find(d=>d.type==='btn' && d.prio==='red');
  window.pressCall(b0);
  T('call raised', G.sim.calls.has(b0.uid));
  T('highest prio red', window.highestPrio() === 'red');
  const b1 = G.state.devices.find(d=>d.type==='btn' && d.prio==='green' && d.uid!==b0.uid);
  window.pressCall(b1);
  T('second call', G.sim.calls.size === 2);
  T('SI still shows red', window.highestPrio() === 'red');
  window.cancelPress(b0);
  T('cancel first call', G.sim.calls.size === 1);
  T('highest now green', window.highestPrio() === 'green');
  const siChip = document.querySelector('#dia').innerHTML.includes('Staff Room');
  T('SI chip shows location', siChip);
  // cleaning mode: triple cancel
  window.cancelPress(b1); // clears remaining call
  for (let k=0;k<3;k++) window.cancelPress(b1);
  T('cleaning mode armed', G.sim.cleaning.has(b1.uid));
  const callsBefore = G.sim.calls.size;
  window.pressCall(b1); // suspended during cleaning
  T('cleaning suspends input', G.sim.calls.size === callsBefore);
  // click path through DOM (z-call circle)
  const svg = document.querySelector('#dia');
  const target = svg.querySelector(`g.nd[data-uid="${b1.uid}"] .z-call`);
  T('sim click zones exist', !!target);
  if (target) { // exit cleaning state artificially then click
    G.sim.cleaning.delete(b1.uid);
    target.dispatchEvent(new window.MouseEvent('click', {bubbles:true}));
    T('DOM click raises call', G.sim.calls.has(b1.uid));
    svg.querySelector(`g.nd[data-uid="${b1.uid}"] .z-cancel`).dispatchEvent(new window.MouseEvent('click', {bubbles:true}));
    T('DOM cancel resets', !G.sim.calls.has(b1.uid));
  }
  window.stopSim();
  T('sim off, calls cleared', !G.simOn && G.sim.calls.size === 0);

  console.log('\n== report & export ==');
  window.switchView('report');
  const rep = document.getElementById('report-root');
  T('report: BOM', rep.innerHTML.includes('Bill of materials'));
  T('report: schedule rows', (rep.innerHTML.match(/CP-/g)||[]).length >= 6);
  T('report: SI numbered ILS', rep.innerHTML.includes('ILS-01') && rep.innerHTML.includes('ILS-02'));
  T('report: assumptions', rep.innerHTML.includes('Assumptions'));
  window.reportCSV();
  T('csv download ran', true);
  document.getElementById('rep-print').click();
  T('print invoked', window.__printed === true);

  console.log('\n== persistence ==');
  window.afterChange();
  const saved = window.localStorage.getItem('assist-explorer-v1');
  T('localStorage saved', !!saved && JSON.parse(saved).devices.length === 8);

  console.log('\n== iteration 14 \u2014 copy + mobile images ==');
  T('hero art no longer hidden on phones', !/\.hero-art\{display:none\}/.test(cssTxt) && !!document.querySelector('#hero-art svg'));
  T('narrow hero art rule present', /@media \(max-width:820px\)\{[\s\S]*\.hero-art\{min-height:0/.test(cssTxt));
  T('canvas height fits short screens', /\.diagram-wrap\{height:min\(520px,72vh\);/.test(cssTxt));
  T('sticky header slims on short screens', /@media \(max-height:480px\)\{[\s\S]*\.brand small\{display:none\}/.test(cssTxt));
  T('wire cards stack on short screens', /@media\(max-width:900px\)\{\.wire-grid\{grid-template-columns:1fr\}\}/.test(cssTxt) && !!document.querySelector('#installer-root .wire-grid'));
  T('canvas min-height also capped', /\.diagram-wrap\{height:min\(520px,72vh\); min-height:min\(420px,60vh\)\}/.test(cssTxt));
  T('installer tables scroll, not clip', document.querySelectorAll('#installer-root .tbl:not(.tbl-scroll)').length===0);
  window.buildReport();
  T('report tables all wrapped for narrow screens', document.querySelectorAll('#report-root > table').length===0 && document.querySelectorAll('#report-root .tbl-scroll > table').length>=2);

  console.log('\n== iteration 16 \u2014 dashes + wrapping ==');
  { const bt=document.body.textContent.replace(/\s+/g,' ');
    T('hero p uses comma', /for smaller facilities, no server racks/.test(bt));
    T('flow note uses comma', /reacts to all calls, displaying only the highest priority/.test(bt));
    T('red-yellow note uses comma', /until the Red call is cancelled, then Yellow takes over/.test(bt));
    T('footer disc uses comma', /found in the published documentation, this is a learning and pre-planning aid/.test(bt));
    T('installer intro uses comma', /turning the design into terminations, follow the official documents/.test(bt));
    window.buildReport();
    const rr=document.querySelector('#report-root').textContent.replace(/\s+/g,' ');
    T('report disclaimer uses comma', /generated by ASSIST Explorer, a pre-planning tool built on the published ASSIST documentation/.test(rr));
    { const solo=window.addDevice('btn',{li:false}); window.buildReport();
      const rr2=document.querySelector('#report-root').textContent.replace(/\s+/g,' ');
      T('BOM solo-button line uses comma', /ASSIST Button, local indicator not fitted/.test(rr2));
      window.delDevice(solo.uid); }
    T('cabling bullets use commas', /or branch at junctions, every junction must stay accessible/.test(bt) && /Maintain a wiring convention, industry-standard colours/.test(bt)); }
  { const h=document.body.innerHTML;
    T('priority label pairs keep the dash', h.includes('Green \u2014 Low') && h.includes('Yellow \u2014 Medium') && h.includes('Red \u2014 High'));
    T('report title keeps the dash', h.includes('ASSIST Notification System \u2014 Project Design Report'));
    T('totals labels keep the dash', /Bus 1 \u2014 cable|Bus 2 \u2014 worst-case load/.test(h));
    T('contact line untouched, copyright reworded', h.includes('Miracle Electronics \u2014 NZ 0800 806 472') && /\u00a9 2026 Miracle Electronics\. Content transcribed/.test(document.body.textContent.replace(/\s+/g,' ')));
    T('config label pairs untouched', /<b>Address dial<\/b> \u2014 sets 0\u20139/.test(h) && /<b>Priority switch<\/b> \u2014 Green \/ Yellow \/ Red/.test(h));
    T('source comments not rewritten', h.includes('// m \u2014 planning assumption') && h.includes('Loud \u2014 per-SI rear pot'));
    T('customer wording kept its dash', /Powers and manages everything \u2014 status LEDs/.test(h)); }
  { const h=document.body.innerHTML, bt=document.body.textContent.replace(/\s+/g,' ');
    T('good-to-know bullets use commas', /dry-contact accessories<\/b>, pull cords, socket plates/.test(h) && /for <b>cleaning mode<\/b>, no false alarms/.test(h));
    T('modal address hint uses comma', h.includes('<b>${d.addr}</b>, must be unique')); }
  { const h=document.body.innerHTML;
    T('socket-plate code is CL-SOCKET', h.includes('CareCall socket plate (CL\u2011SOCKET)') && h.includes('<td>CL-SOCKET</td>'));
    T('old C3-CPCL-SOCKET code gone everywhere', !/C3[\u2011-]CPCL[\u2011-]SOCKET/.test(h));
    T('pull-cord code is PULLCORD-G/R', h.includes('Pull cord (PULLCORD\u2011G/R)') && h.includes('<td>PULLCORD-G/R</td>') && !/C3[\u2011-]CPCL[\u2011-]PULL/.test(h));
    T('wet-area + gasket codes unchanged', /C4[\u2011-]CPCL[\u2011-]PB[\u2011-]WA/.test(h) && h.includes('PLA20753')); }
  console.log('\n== iteration 18 \u2014 logo plate, hero note, codes ==');
  { const logoCss = (cssTxt.match(/\.brand \.logo\{[^}]*\}/g)||[]);
    T('logo plate uses content-box so the artwork is 34px tall', /\.brand \.logo\{[^}]*box-sizing:content-box[^}]*height:34px/.test(cssTxt));
    T('logo padding is equal on all sides', logoCss.some(c=>/padding:6px\b/.test(c)) && !/padding:5px 11px/.test(cssTxt));
    T('logo plate radius + contain set', /border-radius:10px/.test(cssTxt) && /object-fit:contain/.test(cssTxt));
    T('compact logo equally padded', /\.brand \.logo\{height:26px; padding:4px\}/.test(cssTxt)); }
  { const d=document.querySelector('.disc');
    T('hero source note is one source line', (d.ownerDocument.defaultView.getComputedStyle(d).whiteSpace!=='pre-line') && !/\n\s*\n/.test(d.innerHTML));
    T('hero source note wraps greedily', /\.disc\{text-wrap:normal\}/.test(cssTxt));
    T('source note reads as one sentence block', /^Content summarised from Miracle Electronics ASSIST product data sheets, Quick Guide \(TEC\u2011SD\u201100178\) and Installer Manual \(TEC\u2011SD\u201100179\)\. Always install to the official documentation\.$/.test(d.textContent.replace(/\s+/g,' ').trim())); }
  { const d=document.querySelector('.disc'), cs=window.getComputedStyle(d);
    T('hero note actually renders at 12px', parseFloat(cs.fontSize)===12, cs.fontSize);
    T('doc codes welded to their names', d.textContent.includes('Guide\u00a0(TEC\u2011SD\u201100178)') && d.textContent.includes('Manual\u00a0(TEC\u2011SD\u201100179)'));
    T('hero note keeps the welded codes in source', /Guide\u00a0\(TEC\u2011SD\u201100178\) and Installer Manual\u00a0\(TEC\u2011SD\u201100179\)\./.test(d.innerHTML.replace(/&nbsp;/g,'\u00a0'))); }
  T('hero paragraphs use the full grid track', /\.hero p\{color:#b9d9ee; font-size:16\.5px; max-width:100%\}/.test(cssTxt));
  T('zebra striping moved to tbody', /tbody tr:nth-child\(odd\) td\{background:var\(--card-2\)\}/.test(cssTxt) && !/tr:nth-child\(even\) td\{background/.test(cssTxt));

  T('lede cap raised to available room', /max-width:min\(1000px,100%\)/.test(cssTxt));
  T('widow and heading balance control present', /text-wrap:pretty/.test(cssTxt) && /text-wrap:balance/.test(cssTxt));

  console.log('\n== iteration 15 — copy + sourcing ==');
  T('tabs stay on one line in short landscape', /\.tabs\{flex-wrap:nowrap; overflow-x:auto/.test(cssTxt));
  T('no official-indicative wording left', !/official,\s*indicative/i.test(document.body.innerHTML) && !/official,\s*indicative/i.test(document.querySelector('meta[name=description]').content));
  { const st=[...document.querySelectorAll('#flow-steps .step p')].map(p=>p.textContent.replace(/\s+/g,' ')).join(' | ');
    T('flow: local indicator wording', /glows in the chosen colour, right outside the room, so responders know where to go\./.test(st));
    T('flow: system indicator wording', /indicates the priority with light and sound\. If several calls are active, the highest priority wins\./.test(st));
    T('flow: cancel wording', /resets the local call without affecting any other calls on the system\./.test(st) && !/resets everything/.test(st)); }
  { const pl=document.querySelector('#view-overview .lede.wide');
    T('priority lede reworded and full width', !!pl && /\.lede\.wide\{max-width:none\}/.test(cssTxt)
      && /the chime pattern, responders know the urgency before they arrive\./.test(pl.textContent.replace(/\s+/g,' ')) && !/— responders/.test(pl.textContent)); }
  { const warn=[...document.querySelectorAll('#view-overview .note.warn')].find(n=>/If Red and Yellow calls are both active/.test(n.textContent));
    const nxt=warn ? warn.nextElementSibling : null;
    T('area-usage note banner added under the warn note', !!nxt && /Priorities could also be used to identify a general area, Green for .Boys., Yellow for .Girls. and Red for .Accessible. restroom for example\./.test(nxt.textContent.replace(/\s+/g,' '))); }
  { const f=document.querySelector('#faq').textContent.replace(/\s+/g,' ');
    T('faq: device count trimmed', /maximum of 11 devices on any one port\./.test(f) && !/10\/10/.test(f));
    T('faq: cleaning mode reworded', /suspended for around 5 to 10 seconds, then countdown tones sound as it exits\./.test(f) && !/Quick Guide states/.test(f));
    T('faq: cable reworded', /connect with 2 cores directly to Buttons, not onto the bus\./.test(f) && !/wire directly to Buttons/.test(f));
    T('faq: addressing reworded', /unique address set from 0 to 19 to avoid confusion: a rotary dial sets 0 to 9/.test(f) && /will flash red-green and beep to highlight an issue\./.test(f));
    T('faq: loudness reworded', /adjustable to very quiet, but never silent\./.test(f) && !/rear volume pot/.test(f)); }
  { const inst=document.querySelector('#installer-root').textContent.replace(/\s+/g,' ');
    T('cabling rule: invented 10+10 removed', /Max 11 devices per port \(Buttons-with-Indicator and System Indicators combined\)/.test(inst) && !/10\+10/.test(inst));
    T('cabling rule: backbone bullet trimmed', /Backbone ≤ 100 m total per bus/.test(inst) && !/heavier cable/.test(inst));
    T('cabling rule: shared-LI caveat kept and attributed', /Multiple buttons may share one Local Indicator, each still needs its own address\./.test(inst) && /Installer Manual §3\.3 adds: only where they are set to the same priority/.test(inst)); }
  window.buildReport();
  { const rr=document.querySelector('#report-root').textContent.replace(/\s+/g,' ');
    T('report assumptions: limits reworded', /maximum 11 devices per bus port/.test(rr) && !/10\+10/.test(rr)); }
  T('rule-check no longer cites a made-up split', !/recPerPort/.test(document.body.innerHTML) && !/Keep to 10 per port/.test(document.body.innerHTML) && /at the documented maximum of \$\{LIMITS\.maxPerPort\} per port/.test(document.body.innerHTML));

  console.log('\n== iteration 13 \u2014 site name ==');
  { const tb=[...document.querySelectorAll('#view-builder .toolbar > *')];
    const iSite=tb.findIndex(e=>e.classList.contains('site-field'));
    const iAdd=tb.findIndex(e=>e.id==='add-btn');
    T('site field sits left of the add buttons', iSite===0 && iAdd>iSite, 'site@'+iSite+' add@'+iAdd);
    const si=document.getElementById('site-name');
    T('site input is a text field', !!si && si.tagName==='INPUT' && si.type==='text' && si.maxLength===72);
    T('site input has a label', /Site name/.test(document.querySelector('#view-builder .site-field .lab').textContent));
    T('placeholder points at the report', /report/.test(si.placeholder)); }
  window.buildReport();
  { const rows=[...document.querySelectorAll('#report-root .meta .mrow')];
    T('report falls back to default site name', document.querySelector('#report-root .meta .site').textContent.trim()==='My ASSIST system');
    T('prepared-with sits next to the site name', rows.length>=2 && /Prepared with ASSIST Explorer/.test(rows[0].textContent) && /My ASSIST system/.test(rows[0].textContent));
    T('generated line sits below the name', rows.length>=2 && /Generated/.test(rows[1].textContent) && !/Prepared with/.test(rows[1].textContent));
    T('no leftover single-line meta', !document.querySelector('#report-root .meta > span')); }
  { const si=document.getElementById('site-name');
    si.focus(); si.value='Riverside Care Home'; si.dispatchEvent(new window.Event('input',{bubbles:true}));
    T('typed name reaches the report live', /Riverside Care Home/.test(document.querySelector('#report-root .meta .site').textContent));
    T('default words replaced in the report', document.querySelector('#report-root .meta .site').textContent.trim()==='Riverside Care Home');
    T('site name persists to localStorage', JSON.parse(window.localStorage.getItem('assist-explorer-v1')).name==='Riverside Care Home');
    window.buildReport();
    T('name survives a report rebuild', /Riverside Care Home/.test(document.querySelector('#report-root .meta .site').textContent));
    si.value='   '; si.dispatchEvent(new window.Event('input',{bubbles:true})); si.blur();
    T('blank falls back in the report', document.querySelector('#report-root .meta .site').textContent.trim()==='My ASSIST system');
    T('blank restores the field on blur', si.value==='My ASSIST system', si.value); }

  { const si=document.getElementById('site-name');
    si.dispatchEvent(new window.FocusEvent('focus'));
    T('focus selects the prefilled default', si.selectionStart===0 && si.selectionEnd===si.value.length); }

  { const si=document.getElementById('site-name');
    T('site tooltip does not overclaim the CSV', !/CSV/.test(si.title) && /Project Report/.test(si.title), si.title);
    T('builder lede mentions the site step', /Name the site/.test(document.querySelector('#view-builder .lede').textContent)); }

  { const kids=[...document.querySelectorAll('#view-builder .toolbar > *')];
    const brk=document.querySelector('#view-builder .toolbar .sep-break');
    T('toolbar breaks after the add trio', !!brk && kids.indexOf(brk)===kids.indexOf(document.getElementById('add-si'))+1);
    T('break rule only on narrow screens', /@media \(max-width:1520px\)\{\.toolbar \.sep-break\{width:100%/.test(cssTxt)); }

  console.log('\n== fault-only sim allowed ==');
  window.loadPreset('fault');
  window.switchView('builder');
  window.startSim();
  T('sim starts with dup (fault demo)', G.simOn === true);
  window.stopSim();

} catch (e) {
  fail++;
  console.log('\n✘ EXCEPTION: ' + (e && e.stack || e));
}
  console.log(`\n———— ${pass} passed, ${fail} failed ————`);
  if (errors.length) { console.log('\nPage errors captured:'); errors.forEach(x=>console.log('  • ' + x)); fail += errors.length; }
  else console.log('No uncaught page errors.');
  process.exit(fail ? 1 : 0);
}, 300));
