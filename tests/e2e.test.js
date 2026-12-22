// Runs the real extension files in Chromium; only the chrome.* APIs are mocked.
const { chromium } = require('playwright');
const path = require('path');
const EXT=path.join(__dirname,'..','extension');
let pass=0, fail=0;
const ok=(n,c,d='')=>{c?pass++:fail++; console.log((c?'PASS ':'FAIL ')+n+(c?'':'  -> '+d));};
const inp=(v,x='')=>`<input type="number" value="${v}" ${x}>`;
// cols: [name, full, isTotal]; students: [{marks:[..], absent}]
function table(id, cols, students, opt={}) {
  const head = `<tr><th rowspan="2">Roll</th><th rowspan="2">Name</th><th colspan="${cols.length}">Marks</th><th rowspan="2">Absent</th></tr><tr>${cols.map(c=>`<th>${c[0]}</th>`).join('')}</tr>`;
  const full = `<tr><td colspan="2">Full Marks *</td>${cols.map(c=>`<td>${c[2]?c[1]:inp(c[1])}</td>`).join('')}<td></td></tr>`;
  const body = students.map((s,i)=>`<tr id="${id}r${i}"><td>${i+1}</td><td class="nm">S${i}</td>${cols.map((c,k)=>`<td id="${id}c${i}_${k}">${c[2]?`<span class="tot">${s.marks[k]}</span>`:inp(s.marks[k])}</td>`).join('')}<td><input type="checkbox" name="absent" ${s.absent?'checked':''}></td></tr>`).join('');
  return `<table id="${id}"><thead>${head}</thead><tbody>${full}${body}</tbody></table>`;
}
const CQ=['CQ',50],MCQ=['MCQ',20],PR=['Practical',25],T=f=>['Total',f,true];
const page_ = b=>`<!doctype html><meta charset="utf-8"><body>${b}</body>`;
let current='';
(async()=>{
  const fs=require('fs'), vm=require('vm');
  const browser=await chromium.launch(); const ctx=await browser.newContext();
  const store={}; const pages=new Set();
  // chrome.* mock: storage lives in Node and is shared by all pages
  await ctx.exposeFunction('__get',d=>({...d,...store}));
  const push=async o=>{const ch={};for(const k in o){ch[k]={newValue:o[k]};store[k]=o[k];} for(const p of ctx.pages()) await p.evaluate(c=>window.__changed?.(c),ch).catch(()=>{});};
  await ctx.exposeFunction('__set',push);
  await ctx.addInitScript(()=>{const L=[],M=[];window.__changed=c=>L.forEach(f=>f(c,'local'));window.__msg=r=>new Promise(res=>{M.forEach(f=>f(r,{},res));setTimeout(()=>res(undefined),50);});
    window.chrome={storage:{local:{get:(d,cb)=>__get(d).then(cb),set:(o,cb)=>__set(o).then(()=>cb&&cb())},onChanged:{addListener:f=>L.push(f)}},runtime:{onMessage:{addListener:f=>M.push(f)},sendMessage(){}},tabs:{query(){}}};});
  const content=fs.readFileSync(EXT+'/content.js','utf8');
  await ctx.route('https://demo.eximusedu.com/**',r=>r.fulfill({contentType:'text/html',body:current+'<script src="/__content.js"></script>'}));
  await ctx.route('**/__content.js',r=>r.fulfill({contentType:'text/javascript; charset=utf-8',body:content}));
  await ctx.route('https://ext.test/**',r=>{const f=r.request().url().split('/').pop();r.fulfill({contentType:(f.endsWith('js')?'text/javascript':'text/html')+'; charset=utf-8',body:fs.readFileSync(EXT+'/'+f)});});
  const set=push;
  const sw={evaluate:async()=>{const d={resultAlertEnabled:true,passPercent:33,alertGap:3,autoFill:false};await push(d);for(const k in store)delete store[k];}};
  const page=await ctx.newPage(); const errors=[]; page.on('pageerror',e=>errors.push(e.message));
  const load=async b=>{current=page_(b); await page.goto('https://demo.eximusedu.com/exams/records/x'); await page.waitForTimeout(700);};
  // state of a cell: [color, pass, applyText]
  const st=s=>page.$eval('#'+s,c=>{const t=c.querySelector('.exim-alert-tag');return t?[c.classList.contains('exim-alert-near')?'orange':'red',+t.textContent.match(/Pass (\d+)/)[1],!!t.querySelector('button'),c.querySelectorAll('.exim-alert-tag').length]:null;});
  const eq=async(n,s,exp)=>{const g=await st(s);ok(n,JSON.stringify(g)===JSON.stringify(exp),JSON.stringify(g));};

  // 1-4 structures
  for (const [name,cols,marks] of [
    ['CQ+MCQ+PR+Total',[CQ,MCQ,PR,T(95)],[3,1,8,12]],
    ['CQ+MCQ+Total',[CQ,MCQ,T(70)],[3,1,4]],
    ['CQ+PR+Total',[CQ,PR,T(75)],[3,8,11]],
    ['MCQ+PR+Total',[MCQ,PR,T(45)],[1,8,9]]]) {
    await load(table('a',cols,[{marks},{marks:cols.map(c=>c[1])},{marks,absent:true}]));
    for (let k=0;k<cols.length;k++){
      const [h,f,isT]=cols[k], p=isT?Math.floor(f*.33):Math.ceil(f*.33), m=marks[k];
      await eq(`${name}: ${h} full ${f} -> pass ${p}`,'ac0_'+k,[p-m<=3?'orange':'red',p,!isT,1]);
      await eq(`${name}: ${h} passing student no alert`,'ac1_'+k,null);
      await eq(`${name}: ${h} absent no alert`,'ac2_'+k,null);
    }
  }
  // 5 single column; 6 pass marks
  for (const [h,f,p] of [['Marks',100,33],['Total Marks',50,17],['Marks',70,24],['Written',30,10],['Marks',25,9],['Viva',20,7]]) {
    await load(table('s',[[h,f]],[{marks:[1]},{marks:[p]},{marks:[p-1]},{marks:[p-3]},{marks:[p-4]}]));
    await eq(`single "${h}" ${f} -> ${p}`,'sc0_0',['red',p,true,1]);
    await eq(`single ${f}: at pass no alert`,'sc1_0',null);
    await eq(`single ${f}: 1 short orange`,'sc2_0',['orange',p,true,1]);
    await eq(`single ${f}: 3 short orange`,'sc3_0',['orange',p,true,1]);
    await eq(`single ${f}: 4 short red`,'sc4_0',['red',p,true,1]);
  }
  // reordered columns, Total first, rowspan header, no thead
  await load(`<table><tr><th rowspan="2">Roll</th><th rowspan="2">Total</th><th colspan="2">Written</th></tr><tr><th>MCQ</th><th>CQ</th></tr><tr><td>Full Marks *</td><td>70</td><td>${inp(20)}</td><td>${inp(50)}</td></tr><tr><td>1</td><td id="t">${inp(4,'readonly')}</td><td id="m">${inp(1)}</td><td id="c">${inp(3)}</td></tr></table>`);
  await eq('reordered: total','t',['red',23,false,1]); await eq('reordered: mcq','m',['red',7,true,1]); await eq('reordered: cq','c',['red',17,true,1]);
  // unknown full marks -> skip
  await load(table('u',[CQ,['MCQ','']],[{marks:[3,1]}]));
  await eq('known column alerts','uc0_0',['red',17,true,1]); await eq('missing full marks skipped','uc0_1',null);
  await load(`<table id="z"><tr><th>Roll</th><th>CQ</th></tr><tr><td>1</td><td>${inp(1)}</td></tr></table>`);
  ok('no Full Marks row -> nothing',await page.$$eval('.exim-alert-tag',x=>x.length)===0);

  await load(table('w',[CQ,['MCQ',''],['Total','',true]],[{marks:[20,1,5]}]));
  await eq('unknown component -> Total not guessed','wc0_2',null);
  await load(table('w',[['CQ',''],['Total',70]],[{marks:[1,3]}]));
  await eq('unknown CQ -> Total input gets no Apply','wc0_1',['red',23,false,1]);
  await load(table('w',[CQ,MCQ,['Total','',true]],[{marks:[20,8,5]}]));
  await eq('blank Total full -> sum of components','wc0_2',['red',23,false,1]);
  await load(`<table><thead><tr><th>Roll</th><th>CQ</th><th>Select</th></tr><tr><th>Full Marks *</th><th>${inp(50)}</th><th></th></tr></thead><tbody><tr><td>1</td><td id="h">${inp(3)}</td><td><input type="checkbox" name="absent"></td></tr></tbody></table>`);
  await eq('Full Marks row inside thead','h',['red',17,true,1]);
  await load(`<table><tr><th>Roll</th><th>CQ</th><th>অনুপস্থিত</th></tr><tr><td>Full Marks</td><td>50</td><td></td></tr><tr><td>1</td><td id="h">${inp(3)}</td><td><input type="checkbox" checked></td></tr></table>`);
  await eq('unnamed checkbox under Absent header','h',null);
  // 7/8 auto-fill OFF, typing, Tab
  const tbl=()=>table('a',[CQ,MCQ,PR,T(95)],[{marks:['','','','']},{marks:['','','','']}]);
  await load(tbl());
  await page.focus('#ac0_0 input'); await page.keyboard.type('3'); await page.waitForTimeout(600);
  await eq('no alert while typing','ac0_0',null);
  await page.$eval('#ac0_3 .tot',e=>e.textContent='3'); await page.waitForTimeout(600);
  await eq('no total alert while typing','ac0_3',null);
  const focused=()=>page.evaluate(()=>document.activeElement.closest('td')?.id);
  await page.keyboard.press('Tab'); await page.waitForTimeout(600);
  ok('Tab goes to next input',await focused()==='ac0_1',await focused());
  await eq('alert after blur, value untouched','ac0_0',['red',17,true,1]);
  ok('value unchanged with auto-fill off',await page.inputValue('#ac0_0 input')==='3');
  ok('Apply tabIndex -1',await page.$eval('.exim-alert-apply',b=>b.tabIndex)===-1);
  await page.keyboard.press('Shift+Tab'); ok('Shift+Tab back',await focused()==='ac0_0');
  await page.keyboard.press('Tab'); await page.keyboard.type('1'); await page.keyboard.press('Tab'); await page.waitForTimeout(600);
  ok('Tab skips Apply buttons',await focused()==='ac0_2',await focused());
  await page.click('#ac0_0 .exim-alert-apply'); await page.waitForTimeout(600);
  ok('Apply sets 17',await page.inputValue('#ac0_0 input')==='17');
  ok('Apply leaves others',await page.inputValue('#ac0_1 input')==='1'&&await page.inputValue('#ac0_2 input')==='');
  ok('Apply keeps focus',await focused()==='ac0_2',await focused());
  await eq('alert removed after Apply','ac0_0',null);
  // mouse click into a lower row while an alert is about to appear
  await page.focus('#ac0_2 input'); await page.keyboard.type('2'); await page.click('#ac1_0 input'); await page.waitForTimeout(600);
  ok('mouse click lands on clicked input',await focused()==='ac1_0',await focused());

  // auto-fill ON
  await set({autoFill:true}); await load(tbl());
  await page.focus('#ac0_0 input');
  await page.keyboard.type('14'); await page.waitForTimeout(500);
  ok('auto-fill waits for blur',await page.inputValue('#ac0_0 input')==='14');
  await page.keyboard.press('Tab'); ok('focus next with auto-fill',await focused()==='ac0_1');
  await page.keyboard.type('4'); await page.keyboard.press('Tab'); await page.keyboard.type('24'); await page.keyboard.press('Tab');
  await page.waitForTimeout(600);
  const v=await page.$$eval('#ar0 input[type=number]',x=>x.map(i=>i.value));
  ok('auto-fill own column pass (17,7), passing kept',v.join()==='17,7,24',v.join());
  await page.keyboard.press('Tab'); ok('empty box not filled',await page.inputValue('#ac1_0 input')==='');
  await load(table('a',[CQ,T(50)],[{marks:[3,3],absent:true},{marks:[3,3]}]).replace('<span class="tot">3</span></td><td><input type="checkbox" name="absent" >','<input type="number" value="3" id="ti"></td><td><input type="checkbox" name="absent" >'));
  ok('load never auto-changes',await page.inputValue('#ac1_0 input')==='3');
  await page.focus('#ac0_0 input'); await page.keyboard.press('Tab');
  ok('absent not auto-filled',await page.inputValue('#ac0_0 input')==='3');
  await page.focus('#ti'); await page.keyboard.press('Tab');
  ok('editable Total not auto-filled',await page.inputValue('#ti')==='3');
  await eq('editable Total has no Apply','ac1_1',['red',16,false,1]);
  await page.check('#ar1 [name=absent]'); await page.waitForTimeout(600);
  await eq('ticking absent clears alert','ac1_0',null);
  await page.uncheck('#ar1 [name=absent]'); await page.waitForTimeout(600);
  await eq('unticking restores alert','ac1_0',['red',17,true,1]);
  await set({autoFill:false});

  // auto-fill range boundaries: component 50 (pass 17), single 70 (pass 24)
  for (const [full,p] of [[50,17],[70,24]]) for (const gap of [3,5,0]) {
    await set({autoFill:true,alertGap:gap});
    const marks=[p-1,p-gap,p-gap-1,0].filter(m=>m<p);
    await load(table('g',[['Marks',full]],marks.map(()=>({marks:['']}))));
    for (let i=0;i<marks.length;i++){ await page.focus(`#gc${i}_0 input`); await page.keyboard.type(String(marks[i])); await page.keyboard.press('Tab'); }
    await page.waitForTimeout(600);
    const got=await page.$$eval('#g tbody input[type=number]',x=>x.slice(1).map(i=>+i.value));
    const want=marks.map(m=>p-m<=gap?p:m);
    ok(`full ${full} gap ${gap}: ${marks} -> ${want}`,got.join()===want.join(),got.join());
    if (gap===3) await eq(`full ${full}: far-below stays red`,'gc2_0',['red',p,true,1]);
  }
  await set({autoFill:false,alertGap:3});
  // "+" marks absent; hidden checkbox + label like the real site, row inputs disabled on change
  await set({autoFill:true});
  const cross=n=>`<input type="checkbox" id="absent-${n}" style="display:none" onchange="this.closest('tr').querySelectorAll('input[type=number]').forEach(i=>i.disabled=this.checked)"><label for="absent-${n}">X</label>`;
  const row=n=>`<tr><td>${n}</td><td>${inp('','id="c'+n+'"')}</td><td>${inp('','id="m'+n+'"')}</td><td>${cross(n)}</td></tr>`;
  await load(`<table><tr><th>Roll</th><th>CQ</th><th>MCQ</th><th>A</th></tr><tr><td>Full Marks *</td><td>50</td><td>20</td><td></td></tr>${row(11)}${row(12)}${row(13)}</table>`);
  const checked=n=>page.isChecked('#absent-'+n), at=()=>page.evaluate(()=>document.activeElement.id);
  await page.focus('#c11'); await page.keyboard.type('+');
  ok('+ alone does not click yet',!await checked(11));
  await page.keyboard.press('Tab'); await page.waitForTimeout(300);
  ok('+ Tab marks absent',await checked(11));
  ok('Tab lands on next student',await at()==='c12',await at());
  await page.keyboard.type('+'); await page.keyboard.press('Backspace'); await page.keyboard.press('Tab');
  ok('Backspace cancels',!await checked(12));
  await page.keyboard.type('5+'); await page.keyboard.press('Enter');
  ok('+ from MCQ box, Enter',await checked(12));
  await page.focus('#c13'); await page.keyboard.type('16+'); await page.keyboard.press('Tab'); await page.waitForTimeout(300);
  ok('no auto-fill when marking absent',await checked(13)&&await page.inputValue('#c13')==='16');
  // page that disables the row a moment later
  await load(`<table><tr><th>Roll</th><th>CQ</th><th>MCQ</th><th>A</th></tr><tr><td>Full Marks *</td><td>50</td><td>20</td><td></td></tr>${row(11)}${row(12)}</table>`.replace(/onchange="([^"]*)"/g,'onchange="setTimeout(()=>{$1},30)"'));
  await page.focus('#c11'); await page.keyboard.type('+'); await page.keyboard.press('Tab'); await page.waitForTimeout(400);
  ok('late disable: focus recovered on next student',await at()==='c12',await at());
  // "+" delivered by an input method: no keydown, only text input
  await load(`<table><tr><th>Roll</th><th>CQ</th><th>MCQ</th><th>A</th></tr><tr><td>Full Marks *</td><td>50</td><td>20</td><td></td></tr>${row(11)}</table>`);
  await page.focus('#c11'); await page.keyboard.insertText('+'); await page.keyboard.press('Tab');
  ok('input-method + marks absent',await checked(11));
  // one cross per component
  const pc=n=>`<td>${inp('','id="p'+n+'"')}</td><td><input type="checkbox" id="absent-${n}"><label for="absent-${n}">X</label></td>`;
  await load(`<table><tr><td>1</td>${pc(1)}${pc(2)}</tr></table>`);
  await page.focus('#p2'); await page.keyboard.type('+'); await page.keyboard.press('Tab');
  ok('per-component cross: only its own',await checked(2)&&!await checked(1));
  await set({autoFill:false});
  // 10 dynamic rendering
  await load('<div id="root"></div>');
  await page.evaluate(h=>setTimeout(()=>root.innerHTML=h,200),table('d',[CQ,MCQ,T(70)],[{marks:[3,1,4]}])); await page.waitForTimeout(1000);
  await eq('late-rendered table','dc0_0',['red',17,true,1]);
  await page.evaluate(()=>{window.n=0;new MutationObserver(r=>n+=r.length).observe(root,{subtree:true,childList:true,attributes:true,characterData:true});}); await page.waitForTimeout(1500);
  ok('no mutation loop when idle',await page.evaluate(()=>n)===0,await page.evaluate(()=>n));
  await page.$eval('#dc0_2 .tot',e=>e.firstChild.data='30'); await page.waitForTimeout(700);
  await eq('text-node update rescanned','dc0_2',null);
  await page.evaluate(()=>{const r=dr0.cloneNode(true);r.id='new';r.cells[2].id='nc';r.querySelectorAll('.exim-alert-tag').forEach(x=>x.remove());d.tBodies[0].append(r);}); await page.waitForTimeout(700);
  await eq('added row, single tag','nc',['red',17,true,1]);
  // settings, persistence, popup
  await set({passPercent:40,alertGap:10}); await page.waitForTimeout(500);
  await eq('40% and gap 10 live','dc0_0',['red',20,true,1]); await eq('gap 10 -> orange','dc0_1',['orange',8,true,1]);
  await set({resultAlertEnabled:false}); await page.waitForTimeout(500);
  ok('disable clears all',await page.$$eval('.exim-alert-tag,.exim-alert-fail,.exim-alert-near',x=>x.length)===0);
  await sw.evaluate(()=>chrome.storage.local.clear());
  const pop=await ctx.newPage(); await pop.goto(`https://ext.test/popup.html`); await pop.waitForTimeout(300);
  const read=()=>pop.evaluate(()=>[alertEnabled.checked,passPercent.value,alertGap.value,autoFill.checked].join());
  ok('popup defaults',await read()==='true,33,3,false',await read());
  await pop.check('#autoFill'); await pop.fill('#passPercent','40'); await pop.click('#saveSettings'); await pop.reload(); await pop.waitForTimeout(300);
  ok('popup settings persist',await read()==='true,40,3,true',await read());
  
  await sw.evaluate(()=>chrome.storage.local.clear()); await pop.close();

  // performance
  await load(table('p',[CQ,MCQ,PR,T(95)],Array.from({length:300},()=>({marks:[3,1,8,12]}))));
  await page.waitForTimeout(1500);
  ok('300 rows alerted once each',await page.$$eval('.exim-alert-tag',x=>x.length)===1200);
  const t0=Date.now(); await page.focus('#pc0_0 input'); await page.keyboard.press('Tab'); await page.waitForTimeout(0); console.log('Tab on 300 rows ms',Date.now()-t0);

  

  // original multi-tab workflow: real background.js + content.js, mocked chrome.tabs
  const sel=n=>`<select name="${n}_id"><option value="">Select</option><option value="7">x</option></select>`;
  current=page_(['session','shift','class','section','semester','exam'].map(sel).join('')+`<select name="subject_id"><option value="">Select</option><option value="1">Bangla</option><option value="2">English</option><option value="3">ICT</option></select><button onclick="document.title='dl'">Download Blank Sheet</button><button onclick="document.title='fx'">Fetch Students</button>`);
  for (const [task,title,wait] of [['fetch','fx',11000],['download','dl',20000]]) {
    await page.goto('https://demo.eximusedu.com/exams/records/x');
    for (const n of ['session','shift','class','section','semester','exam']) await page.selectOption(`[name=${n}_id]`,'7');
    const tabs=[page], upd=new Set(); let onMsg;
    vm.runInNewContext(fs.readFileSync(EXT+'/background.js','utf8'),{setTimeout,chrome:{runtime:{onMessage:{addListener:f=>onMsg=f}},tabs:{
      sendMessage:(i,m,cb)=>tabs[i].evaluate(m=>__msg(m),m).then(r=>cb&&cb(r)),
      create:(o,cb)=>ctx.newPage().then(async p=>{const i=tabs.push(p)-1;cb({id:i});await p.goto(o.url);[...upd].forEach(f=>f(i,{status:'complete'}));}),
      onUpdated:{addListener:f=>upd.add(f),removeListener:f=>upd.delete(f)}}}});
    onMsg({action:'start_process',tab:{id:0,url:'https://demo.eximusedu.com/exams/records/x'},task},{},()=>{});
    await page.waitForTimeout(wait);
    const res=[]; for (const p of tabs) res.push(await p.evaluate(()=>[...document.querySelectorAll('select')].map(s=>s.value).join('')+':'+document.title));
    ok(`${task}: 3 subject tabs with selections carried`,res.sort().join()===[1,2,3].map(s=>'777777'+s+':'+title).join(),JSON.stringify(res));
    for (const p of tabs.slice(1)) await p.close();
  }
  ok('no page errors',!errors.length,errors.join());
  console.log(`\n${pass} passed, ${fail} failed`); await browser.close();
  process.exitCode=fail?1:0;
})();
