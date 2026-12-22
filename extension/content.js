// Existing multi-subject workflow preserved.
function findSelectElement(identifier){let select=document.querySelector(`select[name="${identifier}_id"]`)||document.querySelector(`select[name="${identifier}"]`);if(select)return select;for(const s of document.querySelectorAll('select')){const t=s.closest('.form-group')?.innerText||s.closest('label')?.innerText||'';if(t.toLowerCase().includes(identifier.toLowerCase()))return s;}return null;}
function clickButton(text){for(const el of document.querySelectorAll('a,button'))if(el.innerText.trim().toLowerCase().includes(text.toLowerCase())){el.click();return true;}return false;}
function fillFormStepByStep(formData,targetSubjectValue,task){const steps=[{id:'session',value:formData.session},{id:'shift',value:formData.shift},{id:'class',value:formData.class},{id:'section',value:formData.section},{id:'semester',value:formData.semester},{id:'exam',value:formData.exam}];let currentStep=0;function runNextStep(){if(currentStep<steps.length){const step=steps[currentStep],selectEl=findSelectElement(step.id);if(selectEl&&step.value){selectEl.value=step.value;selectEl.dispatchEvent(new Event('change',{bubbles:true}));currentStep++;setTimeout(runNextStep,500);}else setTimeout(runNextStep,300);}else setTimeout(()=>{const subjectSelect=findSelectElement('subject');if(subjectSelect){subjectSelect.value=targetSubjectValue;subjectSelect.dispatchEvent(new Event('change',{bubbles:true}));if(task==='download')setTimeout(()=>clickButton('Download Blank Sheet'),10000);else if(task==='fetch')setTimeout(()=>clickButton('Fetch Students'),2000);}},500);}runNextStep();}
chrome.runtime.onMessage.addListener((request,sender,sendResponse)=>{if(request.action==='scrape_and_get_subjects'){const currentSelection={session:findSelectElement('session')?.value||'',shift:findSelectElement('shift')?.value||'',class:findSelectElement('class')?.value||'',section:findSelectElement('section')?.value||'',semester:findSelectElement('semester')?.value||'',exam:findSelectElement('exam')?.value||''};const subjectSelect=findSelectElement('subject');if(!subjectSelect)sendResponse({subjects:[],formData:currentSelection});else{const options=Array.from(subjectSelect.options).filter(o=>o.value&&o.text.trim()&&!o.text.toLowerCase().includes('select')).map(o=>({value:o.value,text:o.text.trim()}));sendResponse({subjects:options,formData:currentSelection});}}if(request.action==='fill_tab_with_data')fillFormStepByStep(request.formData,request.subjectValue,request.task);return true;});

// Result Alert & Smart Pass Mark System
const ALERT_DEFAULTS = { resultAlertEnabled: true, passPercent: 33, alertGap: 3, autoFill: false };
const SCORE_SELECTOR = 'input[type="number"],input[type="text"],input[type="tel"],input:not([type])';
const FULL_LABEL = /fullmark|পূর্ণমান|পূর্ণনম্বর/;
const SKIP_LABEL = /passmark|highestmark|পাসনম্বর/;
const TOTAL_LABEL = /\btotal\b|মোট|সর্বমোট/i;
const ABSENT_LABEL = /absent|\babs\b|অনুপস্থিত/i;
let alertSettings = { ...ALERT_DEFAULTS }, settingsReady = false, scanTimer = null, pointerDown = false, scanPending = false;
const typingInputs = new WeakSet(); // inputs being typed in: no alert until focus leaves

function num(v) {
  const s = String(v ?? '').replace(/,/g, '').trim();
  if (!s) return NaN;
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}
// Cell text without our own alert tags.
function textOf(el) {
  if (!el) return '';
  if (!el.querySelector('.exim-alert-tag')) return (el.textContent || '').trim();
  const clone = el.cloneNode(true);
  clone.querySelectorAll('.exim-alert-tag').forEach(x => x.remove());
  return (clone.textContent || '').trim();
}
const squash = s => s.toLowerCase().replace(/[\s._*:()\-]/g, '');

// Visual grid of the table, honouring colSpan and rowSpan.
function buildGrid(table) {
  const rows = Array.from(table.rows), grid = rows.map(() => []);
  rows.forEach((row, r) => {
    let c = 0;
    for (const cell of row.cells) {
      while (grid[r][c]) c++;
      const width = cell.colSpan || 1, height = cell.rowSpan; // 0 = rest of section
      for (let y = r; y < rows.length && rows[y].parentNode === row.parentNode && (height === 0 || y < r + height); y++)
        for (let x = c; x < c + width; x++) grid[y][x] = cell;
      c += width;
    }
  });
  return { rows, grid };
}
// The single mark input of a cell; null if there is none or if it is ambiguous.
function scoreInput(cell) {
  const found = cell ? cell.querySelectorAll(SCORE_SELECTOR) : [];
  return found.length === 1 ? found[0] : null;
}
function cellNumber(cell) {
  const input = scoreInput(cell);
  return num(input ? input.value : textOf(cell));
}
function passMark(full, isTotal) {
  const raw = full * Number(alertSettings.passPercent) / 100;
  return isTotal ? Math.floor(raw + 1e-9) : Math.ceil(raw - 1e-9);
}
function isAbsent(row, grid, r, headerRows) {
  const boxes = Array.from(row.querySelectorAll('input[type="checkbox"]'));
  if (!boxes.length) return false;
  const named = boxes.filter(box => {
    const attrs = Array.from(box.attributes, a => a.value).join(' ') + ' ' + Array.from(box.labels || [], textOf).join(' ');
    const column = grid[r].indexOf(box.closest('td,th'));
    return /absent|অনুপস্থিত/i.test(attrs) || (column >= 0 && headerRows.some(h => ABSENT_LABEL.test(textOf(grid[h][column]))));
  });
  // If no checkbox can be identified as "absent", any checked one blocks the row (safe side).
  return (named.length ? named : boxes).some(box => box.checked);
}

// Reads one table and returns every mark cell that can be judged safely.
function analyzeTable(table) {
  const { rows, grid } = buildGrid(table);
  let fullRow = -1, labelCell = null;
  for (let r = 0; r < rows.length && fullRow < 0; r++) {
    const label = Array.from(rows[r].cells).find(c => FULL_LABEL.test(squash(textOf(c))));
    if (label && Array.from(rows[r].cells).some(c => c !== label && cellNumber(c) > 0)) { fullRow = r; labelCell = label; }
  }
  if (fullRow < 0) return [];

  const special = r => r === fullRow || Array.from(rows[r].cells).some(c => SKIP_LABEL.test(squash(textOf(c))));
  const inHead = r => rows[r].parentNode.tagName === 'THEAD' || Array.from(rows[r].cells).every(c => c.tagName === 'TH');
  const firstData = rows.findIndex((row, r) => !special(r) && !inHead(r) && row.querySelector(SCORE_SELECTOR));
  if (firstData < 0) return [];
  const headerRows = [], studentRows = [];
  rows.forEach((row, r) => {
    if (special(r)) return;
    if (r < firstData || inHead(r)) headerRows.push(r); else studentRows.push(r);
  });
  const headerWidth = Math.max(0, ...headerRows.map(r => grid[r].length));

  // Lowest header text of a column, so a group heading never overrides a sub-heading.
  const leafHeader = x => {
    for (let i = headerRows.length - 1; i >= 0; i--) {
      const t = textOf(grid[headerRows[i]][x]);
      if (/\p{L}/u.test(t)) return t;
    }
    return '';
  };
  const columns = [];
  for (let x = 0; x < grid[fullRow].length; x++) {
    const cell = grid[fullRow][x];
    if (!cell || cell === labelCell) continue;
    const full = (cell.colSpan || 1) === 1 ? cellNumber(cell) : NaN;
    const total = TOTAL_LABEL.test(leafHeader(x));
    const hasInput = studentRows.some(r => scoreInput(grid[r][x]));
    if (full > 0 || total) columns.push({ x, full, total, hasInput });
  }
  // A lone "Total Marks" input column is the mark column itself, not a calculated total.
  const markColumns = columns.filter(c => c.hasInput || c.total);
  const otherInputs = x => studentRows.some(r => Array.from(rows[r].querySelectorAll(SCORE_SELECTOR)).some(i => i !== scoreInput(grid[r][x])));
  if (markColumns.length === 1 && markColumns[0].hasInput && !otherInputs(markColumns[0].x)) markColumns[0].total = false;

  const items = [];
  for (const r of studentRows) {
    // A row whose width matches neither the header nor Full Marks row could be misaligned: skip it.
    if (grid[r].length !== grid[fullRow].length && grid[r].length !== headerWidth) continue;
    if (isAbsent(rows[r], grid, r, headerRows)) continue;
    const rowInputs = markColumns.map(c => scoreInput(grid[r][c.x])).filter(Boolean);
    const busy = rowInputs.some(i => typingInputs.has(i));
    for (const col of markColumns) {
      const cell = grid[r][col.x];
      if (!cell || cell.parentNode !== rows[r] || (cell.colSpan || 1) !== 1) continue;
      const input = scoreInput(cell);
      let full = col.full;
      if (col.total && !(full > 0)) {
        const parts = markColumns.filter(c => !c.total);
        // Sum the components only if every mark box in the row has a known Full Marks.
        const known = new Set(markColumns.map(c => scoreInput(grid[r][c.x])));
        const complete = parts.length && parts.every(c => c.full > 0) && Array.from(rows[r].querySelectorAll(SCORE_SELECTOR)).every(i => known.has(i));
        full = complete ? parts.reduce((s, c) => s + c.full, 0) : NaN;
      }
      if (!(full > 0) || (!col.total && !input)) continue;
      const score = input ? num(input.value) : num(textOf(cell));
      if (!Number.isFinite(score)) continue;
      const editable = !col.total && !input.disabled && !input.readOnly;
      const typing = input && typingInputs.has(input);
      items.push({ cell, input, score, full, editable, hidden: typing || (col.total && busy), pass: passMark(full, col.total) });
    }
  }
  return items;
}

function itemFor(input) {
  const table = input.closest('table');
  return table ? analyzeTable(table).find(i => i.input === input) : null;
}
// "+" then Tab marks the student absent by clicking the site's own cross (label for="absent-N").
let pendingAbsent = null;
function absentControl(input) {
  const cell = input.closest('td,th'), row = cell?.closest('tr');
  if (!row) return null;
  const SELECTOR = 'label[for^="absent"]';
  let label = cell.querySelector(SELECTOR);
  // Otherwise the first cross to the right, before the next mark box (one per component).
  for (let next = cell.nextElementSibling; !label && next && !next.querySelector(SCORE_SELECTOR); next = next.nextElementSibling)
    label = next.querySelector(SELECTOR);
  // Otherwise the only cross of the row (one per student). Several: don't guess.
  const all = row.querySelectorAll(SELECTOR);
  if (!label && all.length === 1) label = all[0];
  const box = label?.control;
  return box && box.type === 'checkbox' && row.contains(box) ? { label, box } : null;
}
function cancelAbsent() {
  pendingAbsent?.classList.remove('exim-absent-pending');
  pendingAbsent = null;
}
function commitAbsent() {
  const input = pendingAbsent;
  cancelAbsent();
  if (!input?.isConnected) return;
  const control = absentControl(input);
  if (control && !control.box.checked && !control.box.disabled) control.label.click(); // never un-marks
}
// Marking absent may disable the focused box; carry focus on as Tab would have.
function focusNeighbour(from, backwards) {
  const all = Array.from(document.querySelectorAll('a[href],input,select,textarea,button,[tabindex]'));
  const at = all.indexOf(from);
  if (at < 0) return;
  const rest = backwards ? all.slice(0, at).reverse() : all.slice(at + 1);
  rest.find(el => !el.disabled && el.tabIndex >= 0 && el.getClientRects().length)?.focus();
}
// Arms "mark absent" for this box; false when there is no cross that can safely be used.
function startPending(t) {
  const control = absentControl(t);
  if (!control || control.box.checked) return false;
  addStyles();
  cancelAbsent();
  pendingAbsent = t;
  t.classList.add('exim-absent-pending');
  return true;
}
// Some keyboard software (input methods) sends "+" without a usable keydown.
document.addEventListener('beforeinput', e => {
  const t = e.target;
  if (!t.matches?.(SCORE_SELECTOR) || !e.data) return;
  if (e.data === '+' || e.data === '＋') { if (startPending(t)) e.preventDefault(); }
  else if (pendingAbsent === t) cancelAbsent();
}, true);
document.addEventListener('keydown', e => {
  const t = e.target;
  if (!t.matches?.(SCORE_SELECTOR) || e.ctrlKey || e.altKey || e.metaKey) return;
  if (e.key === '+' || e.code === 'NumpadAdd') {
    if (startPending(t)) e.preventDefault();
  } else if (pendingAbsent === t) {
    if (e.key === 'Tab' || e.key === 'Enter') {
      commitAbsent(); // before focus moves, so disabled boxes are skipped
      if (t.disabled) { e.preventDefault(); focusNeighbour(t, e.shiftKey); }
      // Pages that disable boxes a moment later: recover focus if it was dropped.
      else setTimeout(() => { const a = document.activeElement; if (!a || a === document.body || a.disabled) focusNeighbour(t, e.shiftKey); }, 100);
    } else if (!['Shift', 'Process', 'Unidentified'].includes(e.key)) cancelAbsent();
  }
}, true);

function writeMark(input, value) {
  input.value = String(value);
  for (const type of ['input', 'change', 'keyup']) input.dispatchEvent(new Event(type, { bubbles: true }));
}

function addStyles() {
  if (document.getElementById('exim-result-alert-css')) return;
  const st = document.createElement('style');
  st.id = 'exim-result-alert-css';
  st.textContent = '.exim-absent-pending{outline:3px dashed #b42318!important;background:#ffe2e0!important}'
    + '.exim-alert-fail{background:#ffe2e0!important;outline:1px solid #e5484d!important}'
    + '.exim-alert-near{background:#fff0d6!important;outline:1px solid #e68a00!important}'
    + '.exim-alert-tag{display:flex;flex-wrap:wrap;align-items:center;gap:4px;width:max-content;max-width:150px;margin:3px auto 0;padding:2px 6px;border-radius:5px;font:600 11px/1.4 Arial,sans-serif;background:#fff;border:1px solid #d6dce1}'
    + '.exim-alert-tag.fail{color:#b42318;border-color:#e5484d}.exim-alert-tag.near{color:#945800;border-color:#e68a00}'
    + '.exim-alert-apply{border:0;border-radius:4px;padding:3px 6px;background:#16794b;color:#fff;font:600 10px Arial,sans-serif;cursor:pointer}';
  document.documentElement.appendChild(st);
}
function clearCell(cell) {
  cell.classList.remove('exim-alert-fail', 'exim-alert-near');
  cell.querySelectorAll(':scope > .exim-alert-tag').forEach(x => x.remove());
}
// Creates or updates at most one tag per cell; unchanged tags are left untouched.
function showAlert(item) {
  const { cell, input, score, pass, editable } = item;
  const level = pass - score <= Number(alertSettings.alertGap) ? 'near' : 'fail';
  const short = Math.round((pass - score) * 100) / 100;
  const signature = [level, short, pass, editable].join('|');
  cell.classList.toggle('exim-alert-near', level === 'near');
  cell.classList.toggle('exim-alert-fail', level === 'fail');
  let tag = cell.querySelector(':scope > .exim-alert-tag');
  if (tag && tag.dataset.signature === signature && tag.eximInput === input) return;
  if (!tag) { tag = document.createElement('span'); cell.appendChild(tag); }
  tag.className = 'exim-alert-tag ' + level;
  tag.dataset.signature = signature;
  tag.eximInput = input;
  tag.replaceChildren(document.createTextNode(`Pass ${pass} (${short} short)`));
  if (!editable) return;
  const button = document.createElement('button');
  button.type = 'button';
  button.tabIndex = -1;
  button.className = 'exim-alert-apply';
  button.textContent = 'Apply ' + pass;
  button.title = 'Set this mark to ' + pass;
  button.addEventListener('mousedown', e => e.preventDefault()); // keep focus where it is
  button.addEventListener('click', e => {
    e.preventDefault();
    e.stopPropagation();
    const fresh = itemFor(input); // re-check: the page may have changed since the button was drawn
    if (fresh && fresh.editable && fresh.score < fresh.pass) { typingInputs.delete(input); writeMark(input, fresh.pass); }
    scan();
  });
  tag.appendChild(button);
}

function scan() {
  clearTimeout(scanTimer);
  scanTimer = null;
  if (!settingsReady) return;
  if (pointerDown) { scanPending = true; return; } // don't shift the layout in the middle of a click
  const alerted = new Set();
  if (alertSettings.resultAlertEnabled) {
    addStyles();
    document.querySelectorAll('table').forEach(table => {
      for (const item of analyzeTable(table)) {
        if (item.hidden || item.score >= item.pass) continue;
        showAlert(item);
        alerted.add(item.cell);
      }
    });
  }
  document.querySelectorAll('.exim-alert-fail,.exim-alert-near').forEach(c => { if (!alerted.has(c)) clearCell(c); });
}
// Throttle, not debounce: a constantly changing page cannot postpone the scan forever.
function scheduleScan(delay = 250) {
  if (scanTimer === null) scanTimer = setTimeout(scan, delay);
}

chrome.storage.local.get(ALERT_DEFAULTS, s => { alertSettings = { ...ALERT_DEFAULTS, ...s }; settingsReady = true; scheduleScan(300); });
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  Object.keys(ALERT_DEFAULTS).forEach(k => { if (changes[k]) alertSettings[k] = changes[k].newValue ?? ALERT_DEFAULTS[k]; });
  scheduleScan(50);
});

document.addEventListener('input', e => {
  const t = e.target;
  if (!e.isTrusted || !t.matches?.(SCORE_SELECTOR) || !t.closest('table')) return;
  typingInputs.add(t);
  const tag = t.closest('td,th')?.querySelector(':scope > .exim-alert-tag');
  if (tag) clearCell(tag.parentElement);
}, true);
document.addEventListener('focusout', e => {
  const t = e.target;
  if (!t.matches?.(SCORE_SELECTOR) || !t.closest('table')) return;
  if (document.activeElement === t) return; // only the browser window lost focus
  typingInputs.delete(t);
  if (pendingAbsent === t) { commitAbsent(); setTimeout(scan, 0); return; }
  if (settingsReady && alertSettings.resultAlertEnabled && alertSettings.autoFill) {
    const item = itemFor(t);
    // Auto-fill only near misses: short by no more than the alert gap (the orange range).
    const short = item ? item.pass - item.score : 0;
    if (item && item.editable && short > 0 && short <= Number(alertSettings.alertGap)) writeMark(t, item.pass);
  }
  setTimeout(scan, 0);
  setTimeout(scan, 400); // totals recalculated by the page a moment later
}, true);
document.addEventListener('change', () => scheduleScan(), true);
document.addEventListener('pointerdown', () => { pointerDown = true; }, true);
for (const type of ['pointerup', 'pointercancel', 'dragend']) {
  window.addEventListener(type, () => {
    pointerDown = false;
    if (scanPending) { scanPending = false; setTimeout(scan, 50); }
  }, true);
}
window.addEventListener('blur', () => { pointerDown = false; });

const isOwn = n => (n.nodeType === 1 ? n : n.parentElement)?.closest('.exim-alert-tag,#exim-result-alert-css');
new MutationObserver(records => {
  const pageChanged = records.some(m => !isOwn(m.target) && (m.type !== 'childList' || [...m.addedNodes, ...m.removedNodes].some(n => !(n.nodeType === 1 && n.matches('.exim-alert-tag,#exim-result-alert-css')))));
  if (pageChanged) scheduleScan(300);
}).observe(document.documentElement, { childList: true, subtree: true, characterData: true });
