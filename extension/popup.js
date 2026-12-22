document.getElementById('downloadBtn').addEventListener('click',()=>sendMessageToBackground('download'));
document.getElementById('fetchBtn').addEventListener('click',()=>sendMessageToBackground('fetch'));
function sendMessageToBackground(actionType){chrome.tabs.query({active:true,currentWindow:true},tabs=>{if(!tabs[0])return;chrome.runtime.sendMessage({action:'start_process',tab:tabs[0],task:actionType});window.close();});}
const defaults={resultAlertEnabled:true,passPercent:33,alertGap:3,autoFill:false};
const $=id=>document.getElementById(id);
function syncAutoFill(){$('autoFill').disabled=!$('alertEnabled').checked;}
chrome.storage.local.get(defaults,s=>{$('alertEnabled').checked=s.resultAlertEnabled;$('autoFill').checked=s.autoFill;$('passPercent').value=s.passPercent;$('alertGap').value=s.alertGap;syncAutoFill();});
function saveSettings(){const passPercent=Number($('passPercent').value),alertGap=Number($('alertGap').value),status=$('saveStatus');syncAutoFill();if(!$('passPercent').value||!$('alertGap').value||!Number.isFinite(passPercent)||passPercent<=0||passPercent>100||!Number.isInteger(alertGap)||alertGap<0||alertGap>100){status.style.color='#b42318';status.textContent='Enter a percentage from 1 to 100 and a whole gap from 0 to 100.';return;}chrome.storage.local.set({resultAlertEnabled:$('alertEnabled').checked,autoFill:$('autoFill').checked,passPercent,alertGap},()=>{status.style.color='#16834a';status.textContent='Settings saved.';});}
$('saveSettings').addEventListener('click',saveSettings);
['alertEnabled','autoFill','passPercent','alertGap'].forEach(id=>$(id).addEventListener('change',saveSettings));
