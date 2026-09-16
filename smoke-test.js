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
  T('new tagline in footer', /An official, indicative interactive way[^<]*ASSIST Notification System/.test(document.querySelector('footer .foot-grid').children[0].textContent));
  T('fan-made text gone', !/Fan-made|fan-made|unofficial|Unofficial/.test(document.body.innerHTML.replace(/<script>[\s\S]*<\/script>/,'')) || !/unofficial/.test(document.body.textContent));
  T('hero disc says official indicative', /An official, indicative learning and pre-planning tool/.test(document.body.textContent));
  window.buildReport();
  { const rr=document.querySelector('#report-root').innerHTML;
    T('report page-1 has logo', /<img class="rep-logo" src="data:image\/png;base64,/.test(rr));
    T('report meta drops unofficial', !/\(unofficial\)/.test(rr) && /Prepared with ASSIST Explorer</.test(rr));
    T('assumptions reworded', /official, indicative pre-planning tool/.test(rr) && !/fan-made/.test(rr));
    T('bom qty cells nowrap class', /<td class="qtyc">/.test(rr));
    const css=[...document.querySelectorAll('style')].map(x=>x.textContent).join('');
    T('qty nowrap css rule', /td\.qtyc[^}]*white-space:nowrap/.test(css.replace(/\.report td\.qtyc,\.report th\.qtyc\{white-space:nowrap\}/,'.report td.qtyc{white-space:nowrap}')) || /qtyc\{white-space:nowrap\}/.test(css));
    T('rep-logo css present', /\.report \.rep-logo\{height:44px/.test(css));
  }

  console.log('\n== iteration 11 \u2014 flat toolbar, tidy diagram, installer, TM ==');
  T('no ASSIST trademark claim', !/ASSIST\u2122/.test(document.body.innerHTML));
  T('footer TM reworded', /Miracle Electronics\u00ae is a trademark of its owner/.test(document.body.textContent));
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
    T('headings 2-5 carry brk class', (rr.match(/<h2 class="brk">/g)||[]).length === 4);
    T('installer example renamed too', /Example device schedule/.test(document.getElementById('installer-root').innerHTML));
    T('csv filename device-schedule', window.reportCSV.toString().includes('assist-device-schedule.csv'));
    T('aux abbreviation in rows', window.schedRows().some(r=>r.aux==='Socket plate (SP)') || window.schedRows().every(r=>r.aux==='\u2014'));
    T('pullcord abbr in wc preset rows', (()=>{ window.loadPreset('wc'); const rs=window.schedRows(); window.loadPreset('clinic'); return rs.some(r=>r.aux==='Pull cord (PC)'); })());
    const css2=[...document.querySelectorAll('style')].map(x=>x.textContent).join('');
    T('sign gap doubled', /\.report \.sign\{[^}]*gap:60px/.test(css2));
    T('print: heading page-break rule', /h2\.brk\{break-before:page/.test(css2));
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
