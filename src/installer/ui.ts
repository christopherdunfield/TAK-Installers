import metadata from "../../package.json" with { type: "json" };

export function installerHtml(sessionToken: string, platform: NodeJS.Platform = process.platform): string {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>TAK Installer</title>
  <style>
    :root {
      color-scheme: dark;
      --bg: #08100f;
      --panel: #101a18;
      --panel-2: #15231f;
      --line: #294039;
      --text: #edf7f3;
      --muted: #9cb3aa;
      --green: #57d49b;
      --green-2: #1ea36c;
      --amber: #f6c55f;
      --red: #ff7474;
      --blue: #76b9ff;
      --shadow: 0 18px 60px rgba(0,0,0,.28);
    }
    * { box-sizing: border-box; }
    body { margin: 0; min-height: 100vh; background: radial-gradient(circle at 85% 0%, #173329 0, transparent 34%), var(--bg); color: var(--text); font: 15px/1.5 Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; }
    button, input { font: inherit; }
    button { cursor: pointer; }
    .app { min-height: 100vh; display: grid; grid-template-columns: 300px minmax(0,1fr); }
    aside { border-right: 1px solid var(--line); background: rgba(8,16,15,.86); backdrop-filter: blur(18px); padding: 28px 24px; position: sticky; top: 0; height: 100vh; }
    .brand { display:flex; gap:13px; align-items:center; margin-bottom: 30px; }
    .mark { width:44px; height:44px; border:1px solid #3a6555; border-radius:13px; display:grid; place-items:center; background:linear-gradient(145deg,#1a352c,#0d1815); color:var(--green); font-weight:800; letter-spacing:-1px; }
    .brand h1 { font-size:18px; margin:0; letter-spacing:-.3px; }
    .brand p { margin:1px 0 0; color:var(--muted); font-size:12px; }
    .secure { display:flex; align-items:center; gap:8px; color:#bfe8d6; font-size:12px; padding:9px 11px; border:1px solid #285443; background:#10291f; border-radius:9px; margin-bottom: 24px; }
    .dot { width:8px; height:8px; border-radius:50%; background:var(--green); box-shadow:0 0 12px var(--green); }
    nav { display:grid; gap:6px; }
    .step-link { display:grid; grid-template-columns:30px 1fr; gap:10px; align-items:center; padding:10px; color:#829b92; border-radius:9px; transition:.2s; }
    .step-link.active { color:var(--text); background:#15261f; }
    .step-link.complete { color:#b8d8cb; }
    .step-number { width:25px; height:25px; border-radius:50%; border:1px solid #385248; display:grid; place-items:center; font-size:11px; }
    .active .step-number, .complete .step-number { border-color:var(--green-2); color:var(--green); background:#112d22; }
    .aside-footer { position:absolute; bottom:24px; left:24px; right:24px; color:#728b82; font-size:12px; }
    main { min-width:0; padding:48px clamp(28px,5vw,78px); }
    .content { width:min(900px,100%); margin:0 auto; }
    .eyebrow { color:var(--green); text-transform:uppercase; letter-spacing:.14em; font-weight:700; font-size:11px; }
    h2 { font-size:clamp(29px,4vw,42px); line-height:1.12; letter-spacing:-1.3px; margin:9px 0 12px; }
    .lead { color:var(--muted); font-size:17px; max-width:700px; margin:0 0 32px; }
    .card { background:linear-gradient(145deg,rgba(21,35,31,.95),rgba(14,25,22,.95)); border:1px solid var(--line); border-radius:16px; box-shadow:var(--shadow); padding:24px; margin:16px 0; }
    .card h3 { margin:0 0 5px; font-size:17px; }
    .card p { margin:0; color:var(--muted); }
    .grid-2 { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:16px; }
    .grid-3 { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:16px; }
    label { display:block; color:#c9dbd4; font-weight:650; font-size:13px; margin-bottom:7px; }
    .hint { color:#789087; font-size:12px; font-weight:400; margin-top:5px; }
    input[type=text], input[type=password], input[type=number] { width:100%; background:#091310; color:var(--text); border:1px solid #314a41; border-radius:10px; padding:12px 13px; outline:none; transition:.18s; }
    input:focus { border-color:var(--green-2); box-shadow:0 0 0 3px rgba(50,190,128,.12); }
    input:disabled { opacity:.55; }
    .field { margin-bottom:17px; }
    .actions { display:flex; justify-content:space-between; gap:12px; margin-top:28px; padding-top:22px; border-top:1px solid var(--line); }
    .btn { border:1px solid #385047; background:#13211d; color:var(--text); border-radius:10px; padding:11px 17px; font-weight:700; display:inline-flex; align-items:center; justify-content:center; gap:8px; text-decoration:none; }
    .btn:hover { border-color:#55766a; }
    .btn.primary { color:#062016; background:linear-gradient(135deg,#6be0aa,#34bc7e); border-color:#68dba7; }
    .btn.primary:hover { filter:brightness(1.05); }
    .btn.danger { border-color:#6d3434; color:#ffc1c1; }
    .btn:disabled { opacity:.45; cursor:not-allowed; }
    .status-grid { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:12px; }
    .status-item { background:#0b1613; border:1px solid #263c35; border-radius:11px; padding:14px; }
    .status-item span { display:block; color:#81978f; font-size:11px; text-transform:uppercase; letter-spacing:.08em; }
    .status-item strong { display:block; margin-top:4px; font-size:16px; }
    .ok { color:var(--green); } .warn { color:var(--amber); } .bad { color:var(--red); }
    .package-box { display:flex; gap:12px; align-items:flex-end; }
    .package-box .field { flex:1; margin:0; }
    .inspection { margin-top:18px; display:none; }
    .inspection.show { display:block; }
    .file-list { display:grid; gap:6px; max-height:320px; overflow:auto; margin-top:16px; }
    .file-list .btn { justify-content:flex-start; text-align:left; overflow-wrap:anywhere; }
    .hash { font-family:ui-monospace,SFMono-Regular,Consolas,monospace; font-size:11px; word-break:break-all; color:#8fa9a0; }
    .user { border:1px solid #2c443b; background:#0b1613; border-radius:13px; padding:18px; margin:12px 0; }
    .user-head { display:flex; justify-content:space-between; gap:12px; align-items:center; margin-bottom:15px; }
    .check { display:flex; align-items:center; gap:9px; color:#c9dbd4; font-weight:600; font-size:13px; }
    .check input { width:17px; height:17px; accent-color:var(--green-2); }
    .remove { color:#f29a9a; background:transparent; border:0; font-weight:700; }
    .review-section { padding:18px 0; border-bottom:1px solid #263a34; }
    .review-section:last-child { border:0; }
    .review-section h4 { margin:0 0 9px; color:#8fa79e; font-size:11px; text-transform:uppercase; letter-spacing:.1em; }
    .review-row { display:flex; justify-content:space-between; gap:20px; margin:7px 0; }
    .review-row span:first-child { color:var(--muted); }
    .notice { border-left:3px solid var(--blue); background:#10202d; color:#c5dff8; padding:13px 15px; border-radius:7px; margin:15px 0; }
    .notice.warning { border-color:var(--amber); background:#2a2211; color:#f2d798; }
    .notice.error { border-color:var(--red); background:#2b1515; color:#ffc0c0; }
    .progress-wrap { margin:25px 0; }
    .progress { height:8px; background:#17251f; border-radius:999px; overflow:hidden; }
    .progress > div { height:100%; width:6%; background:linear-gradient(90deg,var(--green-2),#79efb8); transition:width .45s ease; }
    .event-log { height:390px; overflow:auto; border:1px solid #273e36; background:#07100e; border-radius:12px; padding:12px; font-family:ui-monospace,SFMono-Regular,Consolas,monospace; font-size:12px; }
    .event { display:grid; grid-template-columns:72px 100px 1fr; gap:10px; padding:6px 5px; border-bottom:1px solid #12231d; }
    .event time { color:#607a70; } .event .phase { color:#77a992; } .event.success .message { color:var(--green); } .event.error .message { color:var(--red); }
    .secret-box { background:#091310; border:1px dashed #426052; border-radius:11px; padding:14px; }
    .secret-row { display:grid; grid-template-columns:1fr auto; gap:12px; align-items:center; margin:8px 0; }
    .secret-value { font-family:ui-monospace,SFMono-Regular,Consolas,monospace; color:#d9eee5; word-break:break-all; }
    .copy { border:1px solid #314b41; background:#13231d; color:#cce2d9; border-radius:7px; padding:6px 9px; }
    .hidden { display:none !important; }
    .spinner { width:17px; height:17px; border:2px solid rgba(255,255,255,.28); border-top-color:currentColor; border-radius:50%; animation:spin .8s linear infinite; }
    @keyframes spin { to { transform:rotate(360deg); } }
    @media(max-width:860px) { .app{grid-template-columns:1fr} aside{position:relative;height:auto;border-right:0;border-bottom:1px solid var(--line);padding:18px} nav,.aside-footer{display:none} main{padding:30px 18px}.grid-2,.grid-3,.status-grid{grid-template-columns:1fr}.package-box{align-items:stretch;flex-direction:column}.event{grid-template-columns:65px 1fr}.event .phase{display:none} }
  </style>
</head>
<body>
<div class="app">
  <aside>
    <div class="brand"><div class="mark">TAK</div><div><h1>TAK Installer</h1><p>Docker deployment wizard</p></div></div>
    <div class="secure"><span class="dot"></span> Local session · secrets stay on this computer</div>
    <nav id="steps"></nav>
    <div class="aside-footer">TAK Installer ${metadata.version} · Standard Docker packages</div>
  </aside>
  <main><div class="content" id="content"></div></main>
</div>
<script>
const TOKEN = ${JSON.stringify(sessionToken)};
const WINDOWS = ${JSON.stringify(platform === "win32")};
const stepNames = ['Welcome','TAK package','Server identity','Resources','Ports','Users','Review','Deploy'];
let step = 0;
let inspection = null;
let plan = null;
let deploymentJob = new URLSearchParams(location.search).get('job');
let resumeMode = false;
const state = {
  packagePath: '', deploymentName: 'tak-local-002', serverIdentity: 'localhost', caName: 'TAK-LOCAL-002-ROOT-CA',
  resources: { takCpu: 4, takMemoryGiB: 8, databaseCpu: 2, databaseMemoryGiB: 4, storageGiB: 40 },
  ports: { clientTls: 18089, webtak: 28443, federationHttps: 18444, certificateEnrollment: 18446, adminWeb: 18451 },
  sharedCertificatePassword: '',
  adminPasswordMode: 'group', adminGroupPassword: '',
  userPasswordMode: 'group', userGroupPassword: '',
  users: [
    { name:'takadmin001', administrator:true, useSharedPassword:true, password:'' },
    { name:'takuser001', administrator:false, useSharedPassword:true, password:'' }
  ]
};
const content = document.getElementById('content');
const steps = document.getElementById('steps');
function esc(value){ return String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
async function api(path, options={}, timeoutMs=0) {
  const controller = new AbortController();
  const timeout = timeoutMs ? setTimeout(()=>controller.abort(),timeoutMs) : null;
  try {
    const response = await fetch(path, { ...options, signal:controller.signal, headers:{'content-type':'application/json','x-tak-installer-token':TOKEN,...(options.headers||{})} });
    const data = await response.json().catch(error=>{if(controller.signal.aborted)throw error;return {error:'Invalid response from installer'};});
    if(!response.ok) throw new Error(data.error || 'Installer request failed');
    return data;
  } catch(error) {
    if(controller.signal.aborted) throw new Error('The installer request timed out. Try again. If this persists, restart the local installer.');
    throw error;
  } finally {
    if(timeout !== null) clearTimeout(timeout);
  }
}
function drawSteps(){ steps.innerHTML=stepNames.map((name,i)=>'<div class="step-link '+(i===step?'active ':i<step?'complete ':'')+'"><span class="step-number">'+(i<step?'✓':i+1)+'</span><span>'+name+'</span></div>').join(''); }
function shell(eyebrow,title,lead,body,back=true,next='Continue'){
  content.innerHTML='<div class="eyebrow">'+eyebrow+'</div><h2>'+title+'</h2><p class="lead">'+lead+'</p>'+body+'<div class="actions">'+(back?'<button class="btn" id="back">Back</button>':'<span></span>')+'<button class="btn primary" id="next">'+next+'</button></div>';
  drawSteps();
  if(back) document.getElementById('back').onclick=()=>{step--;render();};
}
function showError(error){ const old=document.getElementById('page-error'); if(old)old.remove(); const div=document.createElement('div');div.id='page-error';div.className='notice error';div.textContent=error.message||String(error);content.insertBefore(div,content.querySelector('.actions')); }
function number(id){ return Number(document.getElementById(id).value); }
function value(id){ return document.getElementById(id).value.trim(); }
async function render(){
  if(step===0) return welcome(); if(step===1) return packageStep(); if(step===2) return identityStep(); if(step===3) return resourcesStep(); if(step===4) return portsStep(); if(step===5) return usersStep(); if(step===6) return reviewStep(); return deployStep();
}
async function welcome(){
  shell('Local Docker deployment','Deploy TAK Server with confidence','This wizard turns an official TAK Server package into a validated local deployment, administrator identity, client enrollment packages, and private certificate archive.',
    '<div class="card"><h3>System readiness</h3><p>Checking Docker and available resources…</p><div class="status-grid" id="system" style="margin-top:18px"><div class="status-item"><span>Docker</span><strong>Checking…</strong></div><div class="status-item"><span>CPU</span><strong>—</strong></div><div class="status-item"><span>Memory</span><strong>—</strong></div></div></div><div id="recoveries"></div><div class="notice">Your existing TAK deployments are not changed. A new deployment must use a new name and unused host ports.</div>',false,'Start installation');
  const next=document.getElementById('next');next.disabled=true;
  next.onclick=()=>{step=1;render();};
  const retry=document.createElement('button');retry.className='btn';retry.textContent='Retry system check';retry.disabled=true;retry.onclick=()=>welcome();document.getElementById('system').after(retry);
  try { const s=await api('/api/system',{},15000); document.getElementById('system').innerHTML='<div class="status-item"><span>Docker</span><strong class="'+(s.dockerReady?'ok':'bad')+'">'+(s.dockerReady?'Ready · '+esc(s.dockerVersion):'Not running')+'</strong></div><div class="status-item"><span>CPU</span><strong>'+s.cpu+' cores</strong></div><div class="status-item"><span>Memory</span><strong>'+s.memoryGiB+' GiB</strong></div>';next.disabled=!s.dockerReady;const recoveries=await api('/api/recoveries',{},15000);if(step!==0)return;if(recoveries.length)document.getElementById('recoveries').innerHTML='<div class="card"><h3>Finish an interrupted deployment</h3><p style="margin:8px 0 14px">Reuse its running containers and generated certificates. You will re-enter certificate passwords before final packaging.</p>'+recoveries.map((r,i)=>'<button class="btn primary" data-recovery="'+i+'">Resume '+esc(r.request.deploymentName)+'</button>').join(' ')+'</div>';document.querySelectorAll('[data-recovery]').forEach(button=>button.onclick=()=>beginRecovery(recoveries[Number(button.dataset.recovery)])); } catch(e){if(step===0){if(next.disabled)document.getElementById('system').textContent='System check could not finish.';showError(e);}} finally {retry.disabled=false;}

}
function beginRecovery(record){Object.assign(state,record.request);state.sharedCertificatePassword='';state.adminPasswordMode='group';state.adminGroupPassword='';state.userPasswordMode='group';state.userGroupPassword='';state.users=(record.request.users||[]).map(u=>({name:u.name,administrator:u.administrator,useSharedPassword:false,password:''}));inspection=record.inspection;resumeMode=true;step=5;render();}
function packageStep(){
  shell('Step 1 of 6','Select your TAK package','Choose the official TAK Server Docker ZIP. The installer verifies its contents, version, and SHA-256 before it can continue.',
    '<div class="card"><div class="package-box"><div class="field"><label>TAK Server Docker ZIP</label><input id="packagePath" type="text" value="'+esc(state.packagePath)+'" placeholder="C:/path/to/takserver-docker-5.9-RELEASE.zip"></div><button class="btn" id="browse">Browse…</button><button class="btn" id="inspect">Inspect package</button></div><div class="inspection '+(inspection?'show':'')+'" id="inspection">'+inspectionHtml()+'</div></div><div class="notice warning">Select a standard TAK Server Docker ZIP, version 5.6 or later within 5.x. Major releases starting with 6.x are inspection only. Verify startup, administrator login and enrollment before use.</div>');
  document.getElementById('browse').onclick=()=>browsePackages();
  document.getElementById('packagePath').oninput=()=>{inspection=null;document.getElementById('inspection').innerHTML='';document.getElementById('next').disabled=true;};
  document.getElementById('inspect').onclick=inspectPackage;
  document.getElementById('next').disabled=!(inspection&&inspection.supported);
  document.getElementById('next').onclick=()=>{state.packagePath=value('packagePath');step=2;render();};
}
function inspectionHtml(){ if(!inspection)return ''; return '<div class="status-grid"><div class="status-item"><span>Detected version</span><strong class="'+(inspection.supported?'ok':'bad')+'">'+esc(inspection.version)+'</strong></div><div class="status-item"><span>Package entries</span><strong>'+inspection.entryCount+'</strong></div><div class="status-item"><span>Compatibility</span><strong class="'+(inspection.supported?'ok':'bad')+'">'+(inspection.supported?(inspection.evaluation?'Evaluation · PostgreSQL '+esc(inspection.database.major):'Supported'):'Blocked')+'</strong></div></div><p class="hash" style="margin-top:12px">SHA-256 '+esc(inspection.sha256)+'</p>'+(inspection.reason?'<div class="notice error">'+esc(inspection.reason)+'</div>':''); }
async function inspectPackage(){
  const button=document.getElementById('inspect');
  const browse=document.getElementById('browse');
  const pathInput=document.getElementById('packagePath');
  const back=document.getElementById('back');
  button.disabled=browse.disabled=pathInput.disabled=back.disabled=true;
  document.getElementById('next').disabled=true;
  inspection=null;
  button.innerHTML='<span class="spinner"></span> Inspecting';
  const status=document.getElementById('inspection');status.className='inspection show';status.textContent='Reading package contents and calculating SHA-256. Large ZIPs may take a moment.';
  try{
    state.packagePath=value('packagePath');
    inspection=await api('/api/package/inspect',{method:'POST',body:JSON.stringify({path:state.packagePath})},190000);
    state.packagePath=inspection.path;
    render();
  }catch(e){status.textContent='Package inspection did not complete.';showError(e);}
  finally{button.disabled=browse.disabled=pathInput.disabled=back.disabled=false;button.textContent='Inspect package';}
}
async function browsePackages(path){
  const button=document.getElementById('browse');button.disabled=true;button.textContent='Opening folders...';
  const existing=document.getElementById('package-browser');if(existing)existing.remove();
  try{
    const listing=await api('/api/package/browse',{method:'POST',body:JSON.stringify({path:path===undefined?value('packagePath'):path})},15000);
    const panel=document.createElement('div');panel.id='package-browser';panel.className='card';
    panel.innerHTML='<h3>Choose a local TAK Docker ZIP</h3><p>Open a folder, then select a ZIP. Files stay on this computer.</p><div class="package-box" style="margin-top:16px"><div class="field"><label for="browseDirectory">Folder</label><input id="browseDirectory" type="text" value="'+esc(listing.directory)+'"></div><button class="btn" id="browseGo">Open folder</button><button class="btn" id="browseUp" '+(listing.parentDirectory?'':'disabled')+'>Up</button><button class="btn" id="browseCancel">Cancel</button></div><div class="file-list">'+listing.entries.map((entry,i)=>'<button class="btn" data-package-entry="'+i+'">'+(entry.directory?'Folder: ':'ZIP: ')+esc(entry.name)+'</button>').join('')+(listing.entries.length?'':'<p>No folders or ZIP files found here.</p>')+'</div>';
    content.insertBefore(panel,content.querySelector('.actions'));
    document.getElementById('browseGo').onclick=()=>browsePackages(value('browseDirectory'));
    document.getElementById('browseUp').onclick=()=>browsePackages(listing.parentDirectory);
    document.getElementById('browseCancel').onclick=()=>panel.remove();
    document.querySelectorAll('[data-package-entry]').forEach(entryButton=>entryButton.onclick=()=>{
      const entry=listing.entries[Number(entryButton.dataset.packageEntry)];
      if(entry.directory)return browsePackages(entry.path);
      state.packagePath=entry.path;inspection=null;packageStep();
    });
  }catch(e){showError(e);}
  finally{button.disabled=false;button.textContent='Browse...';}
}
function identityStep(){
  shell('Step 2 of 6','Name the deployment','These names identify the Docker resources, TLS server identity, and certificate authority. They are validated before anything is created.',
    '<div class="card"><div class="field"><label>Deployment name</label><input id="deploymentName" type="text" value="'+esc(state.deploymentName)+'"><div class="hint">Creates containers such as '+esc(state.deploymentName)+'-server and '+esc(state.deploymentName)+'-db.</div></div><div class="grid-2"><div class="field"><label>Server identity</label><input id="serverIdentity" type="text" value="'+esc(state.serverIdentity)+'"><div class="hint">Use localhost for this PC, or a DNS name that resolves to it.</div></div><div class="field"><label>Certificate authority name</label><input id="caName" type="text" value="'+esc(state.caName)+'"></div></div></div>');
  document.getElementById('next').onclick=()=>{state.deploymentName=value('deploymentName');state.serverIdentity=value('serverIdentity');state.caName=value('caName');if(!/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(state.deploymentName))return showError(new Error('Deployment name must use lowercase letters, numbers, and hyphens.'));if(!/^[a-zA-Z0-9][a-zA-Z0-9.-]{0,252}$/.test(state.serverIdentity))return showError(new Error('Enter a valid localhost or DNS server identity.'));step=3;render();};
}
function resourcesStep(){
  shell('Step 3 of 6','Size the deployment','Allow 4 CPU and 8 GiB for TAK Server, plus enough total memory for PostgreSQL and the host operating system.',
    '<div class="card"><h3>TAK Server</h3><div class="grid-2" style="margin-top:15px"><div class="field"><label>CPU cores</label><input id="takCpu" type="number" min="1" value="'+state.resources.takCpu+'"></div><div class="field"><label>Memory (GiB)</label><input id="takMemory" type="number" min="2" value="'+state.resources.takMemoryGiB+'"></div></div></div><div class="card"><h3>PostgreSQL</h3><div class="grid-3" style="margin-top:15px"><div class="field"><label>CPU cores</label><input id="dbCpu" type="number" min="1" value="'+state.resources.databaseCpu+'"></div><div class="field"><label>Memory (GiB)</label><input id="dbMemory" type="number" min="2" value="'+state.resources.databaseMemoryGiB+'"></div><div class="field"><label>Planned storage (GiB)</label><input id="storage" type="number" min="10" value="'+state.resources.storageGiB+'"></div></div></div>');
  document.getElementById('next').onclick=()=>{state.resources={takCpu:number('takCpu'),takMemoryGiB:number('takMemory'),databaseCpu:number('dbCpu'),databaseMemoryGiB:number('dbMemory'),storageGiB:number('storage')};step=4;render();};
}
function portsStep(){ const rows=[['clientTls','TAK clients','8089 inside Docker'],['webtak','WebTAK','8443 inside Docker'],['federationHttps','Federation HTTPS','8444 inside Docker'],['certificateEnrollment','Certificate enrollment','8446 inside Docker'],['adminWeb','Admin web UI','8451 inside Docker']];
  shell('Step 4 of 6','Assign host ports','Container service ports remain TAK-standard. Choose unused host ports for this deployment.',
    '<div class="card">'+rows.map(r=>'<div class="review-row" style="align-items:center"><div><strong>'+r[1]+'</strong><div class="hint">'+r[2]+'</div></div><div style="width:150px"><input id="port-'+r[0]+'" type="number" min="1" max="65535" value="'+state.ports[r[0]]+'"></div></div>').join('')+'<button class="btn" id="checkPorts" style="margin-top:15px">Check availability</button><div id="portResult"></div></div>');
  document.getElementById('checkPorts').onclick=async()=>{savePorts();try{const r=await api('/api/ports',{method:'POST',body:JSON.stringify({ports:Object.values(state.ports)})});const used=Object.entries(r).filter(x=>!x[1]).map(x=>x[0]);document.getElementById('portResult').innerHTML='<div class="notice '+(used.length?'error':'')+'">'+(used.length?'Already in use: '+used.join(', '):'All selected ports are available.')+'</div>';}catch(e){showError(e)}};
  document.getElementById('next').onclick=async()=>{savePorts();try{const r=await api('/api/ports',{method:'POST',body:JSON.stringify({ports:Object.values(state.ports)})});const used=Object.entries(r).filter(x=>!x[1]).map(x=>x[0]);if(used.length)throw new Error('These host ports are already in use: '+used.join(', '));step=5;render();}catch(e){showError(e)}};
}
function savePorts(){ for(const key of Object.keys(state.ports))state.ports[key]=number('port-'+key); }
function usersStep(){
  shell('Step 5 of 6','Create certificate users','Set separate password policies for the CA/truststore, administrators, and standard users. Each identity group can share one password or use a unique password per person.',
    '<div class="card"><h3>CA and truststore</h3><div class="field" style="margin-top:14px"><label>CA / truststore password</label><input id="sharedPassword" type="password" value="'+esc(state.sharedCertificatePassword)+'" autocomplete="new-password"><div class="hint">Protects the root truststore. It is independent from administrator and standard-user passwords.</div></div></div>'+passwordPolicyHtml('admin','Administrator certificates',state.adminPasswordMode,state.adminGroupPassword)+passwordPolicyHtml('user','Standard-user certificates',state.userPasswordMode,state.userGroupPassword)+'<div id="users">'+state.users.map(userHtml).join('')+'</div><button class="btn" id="addUser">+ Add user</button>');
  wireUsers();
  document.getElementById('addUser').onclick=()=>{saveUsers();state.users.push({name:'takuser'+String(state.users.length+1).padStart(3,'0'),administrator:false,useSharedPassword:false,password:''});render();};
  document.getElementById('next').onclick=()=>{saveUsers();if(state.sharedCertificatePassword.length<8)return showError(new Error('The CA / truststore password must be at least 8 characters.'));if(!state.users.some(u=>u.administrator))return showError(new Error('Select at least one administrator.'));if(state.adminPasswordMode==='group'&&state.adminGroupPassword.length<8)return showError(new Error('The administrator group password must be at least 8 characters.'));if(state.users.some(u=>!u.administrator)&&state.userPasswordMode==='group'&&state.userGroupPassword.length<8)return showError(new Error('The standard-user group password must be at least 8 characters.'));for(const u of state.users)if(u.password.length<8)return showError(new Error('Every certificate password must be at least 8 characters.'));step=6;render();};
}
function passwordPolicyHtml(key,title,mode,groupPassword){return '<div class="card"><h3>'+title+'</h3><div class="grid-2" style="margin-top:14px"><label class="check"><input type="radio" name="'+key+'-mode" value="group" '+(mode==='group'?'checked':'')+'> One password for all</label><label class="check"><input type="radio" name="'+key+'-mode" value="individual" '+(mode==='individual'?'checked':'')+'> Unique password for each</label></div><div class="field '+(mode==='group'?'':'hidden')+'" style="margin-top:14px"><label>'+title.replace(' certificates','')+' group password</label><input id="'+key+'GroupPassword" type="password" value="'+esc(groupPassword)+'" autocomplete="new-password"></div></div>';}
function userHtml(u,i){const mode=u.administrator?state.adminPasswordMode:state.userPasswordMode;return '<div class="user"><div class="user-head"><strong>User '+(i+1)+' · '+(u.administrator?'Administrator':'Standard user')+'</strong>'+(state.users.length>1?'<button class="remove" data-remove="'+i+'">Remove</button>':'')+'</div><div class="grid-2"><div class="field"><label>User/certificate name</label><input id="user-name-'+i+'" type="text" value="'+esc(u.name)+'"></div><div><label class="check"><input id="user-admin-'+i+'" type="checkbox" '+(u.administrator?'checked':'')+'> Administrator</label></div></div><div class="field '+(mode==='individual'?'':'hidden')+'"><label>Unique .p12 password</label><input id="user-password-'+i+'" type="password" value="'+esc(u.password)+'" autocomplete="new-password"></div></div>';}
function wireUsers(){document.querySelectorAll('input[name="admin-mode"],input[name="user-mode"]').forEach(radio=>radio.onchange=()=>{saveUsers();render();});state.users.forEach((u,i)=>{document.getElementById('user-admin-'+i).onchange=()=>{saveUsers();render();};});document.querySelectorAll('[data-remove]').forEach(b=>b.onclick=()=>{saveUsers();state.users.splice(Number(b.dataset.remove),1);render();});}
function saveUsers(){state.sharedCertificatePassword=document.getElementById('sharedPassword')?.value||state.sharedCertificatePassword;state.adminPasswordMode=document.querySelector('input[name="admin-mode"]:checked')?.value||state.adminPasswordMode;state.userPasswordMode=document.querySelector('input[name="user-mode"]:checked')?.value||state.userPasswordMode;state.adminGroupPassword=document.getElementById('adminGroupPassword')?.value||state.adminGroupPassword;state.userGroupPassword=document.getElementById('userGroupPassword')?.value||state.userGroupPassword;state.users=state.users.map((u,i)=>{const administrator=document.getElementById('user-admin-'+i).checked;const mode=administrator?state.adminPasswordMode:state.userPasswordMode;const groupPassword=administrator?state.adminGroupPassword:state.userGroupPassword;return {name:value('user-name-'+i),administrator,useSharedPassword:false,password:mode==='group'?groupPassword:(document.getElementById('user-password-'+i)?.value||u.password||'')};});}
async function reviewStep(){
  shell('Step 6 of 6','Review before deployment','Nothing is created until you confirm. Password values are intentionally hidden from this plan.',
    '<div class="card" id="review"><p>Building sanitized deployment plan…</p></div><div class="notice warning">'+(resumeMode?'Recovery reuses the matching containers and certificates, then completes administrator access and private packages.':'Deployment builds container images, creates persistent Docker resources, and generates private certificates. Existing deployments are not modified.')+'</div>',true,resumeMode?'Resume deployment':'Deploy TAK Server');
  const button=document.getElementById('next');button.disabled=true;
  try{const response=await api('/api/plan',{method:'POST',body:JSON.stringify({...state,packagePath:state.packagePath})});plan=response.plan;document.getElementById('review').innerHTML=reviewHtml(response);button.disabled=false;}catch(e){showError(e)}
  button.onclick=()=>{step=7;render();};
}
function reviewHtml(r){return '<div class="review-section"><h4>Package</h4><div class="review-row"><span>TAK release</span><strong>'+esc(r.inspection.version)+'</strong></div><div class="review-row"><span>Compatibility</span><strong class="ok">'+(r.inspection.evaluation?'Evaluation only · PostgreSQL '+esc(r.inspection.database.major):'Tested 5.7 profile')+'</strong></div></div><div class="review-section"><h4>Deployment</h4><div class="review-row"><span>Name</span><strong>'+esc(state.deploymentName)+'</strong></div><div class="review-row"><span>Server identity</span><strong>'+esc(state.serverIdentity)+'</strong></div><div class="review-row"><span>Containers</span><strong>'+esc(state.deploymentName)+'-server / -db</strong></div></div><div class="review-section"><h4>Resources</h4><div class="review-row"><span>TAK Server</span><strong>'+state.resources.takCpu+' CPU · '+state.resources.takMemoryGiB+' GiB</strong></div><div class="review-row"><span>PostgreSQL</span><strong>'+state.resources.databaseCpu+' CPU · '+state.resources.databaseMemoryGiB+' GiB</strong></div></div><div class="review-section"><h4>Password policies</h4><div class="review-row"><span>CA / truststore</span><strong>Separate protected password</strong></div><div class="review-row"><span>Administrators</span><strong>'+(state.adminPasswordMode==='group'?'One group password':'Unique per administrator')+'</strong></div><div class="review-row"><span>Standard users</span><strong>'+(state.userPasswordMode==='group'?'One group password':'Unique per user')+'</strong></div></div><div class="review-section"><h4>Users</h4>'+state.users.map(u=>'<div class="review-row"><span>'+esc(u.name)+'</span><strong>'+(u.administrator?'Administrator':'Standard user')+'</strong></div>').join('')+'</div><div class="review-section"><h4>Host ports</h4>'+Object.entries(state.ports).map(x=>'<div class="review-row"><span>'+esc(x[0])+'</span><strong>'+x[1]+'</strong></div>').join('')+'</div>'+(r.plan.warnings.length?'<div class="notice warning">'+r.plan.warnings.map(w=>esc(w.message)).join('<br>')+'</div>':'');}
function deployStep(){ content.innerHTML='<div class="eyebrow">Deployment</div><h2 id="deployTitle">Preparing your TAK Server</h2><p class="lead" id="deployLead">Keep this window open. The first Docker image build can take several minutes.</p><div class="progress-wrap"><div class="progress"><div id="bar"></div></div></div><div class="event-log" id="events"></div><div id="deployActions"></div>';drawSteps();if(deploymentJob)pollJob();else startDeployment(); }
async function startDeployment(){try{const response=await api(resumeMode?'/api/deploy/resume':'/api/deploy',{method:'POST',body:JSON.stringify(state)});deploymentJob=response.jobId;pollJob();}catch(e){deploymentFailed(e)}}
const phasePercent={preflight:5,package:12,configuration:20,images:38,database:55,takserver:68,certificates:78,validation:82,api:86,recovery:88,administrators:91,artifacts:96,complete:100};
async function pollJob(){try{const job=await api('/api/jobs/'+deploymentJob);renderEvents(job.events);const last=job.events[job.events.length-1];if(last)document.getElementById('bar').style.width=(phasePercent[last.phase]||8)+'%';if(job.state==='succeeded')return deploymentComplete(job);if(job.state==='failed')return deploymentFailed(new Error(job.error),job);setTimeout(pollJob,1200);}catch(e){deploymentFailed(e)}}
function renderEvents(events){const box=document.getElementById('events');box.innerHTML=events.map(e=>'<div class="event '+e.level+'"><time>'+new Date(e.at).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit',second:'2-digit'})+'</time><span class="phase">'+esc(e.phase)+'</span><span class="message">'+esc(e.message)+'</span></div>').join('');box.scrollTop=box.scrollHeight;}
function deploymentFailed(e,job){
  document.getElementById('deployTitle').textContent='Deployment needs attention';
  document.getElementById('deployLead').textContent='The deployment stopped. Keep this page open and save the diagnostics before taking further action.';
  const retry=job&&job.retryCompletionAvailable===true;
  const diagnostics=job?'<a class="btn" href="/api/jobs/'+job.id+'/diagnostics?token='+encodeURIComponent(TOKEN)+'">Download diagnostics</a>':'';
  document.getElementById('deployActions').innerHTML='<div class="notice error">'+esc(e.message)+'</div>'+(!retry?'<div class="notice warning">Completion retry is unavailable because the required certificates have not been confirmed. Save diagnostics to identify the first failure.</div>':'')+'<div class="actions">'+(retry?'<button class="btn primary" id="retryCompletion">Retry completion</button>':'')+diagnostics+'<button class="btn" onclick="location.reload()">Start over</button></div>';
  if(retry)document.getElementById('retryCompletion').onclick=retryCompletion;
}
async function retryCompletion(){const button=document.getElementById('retryCompletion');button.disabled=true;button.innerHTML='<span class="spinner"></span> Checking existing deployment';document.getElementById('deployTitle').textContent='Recovering your TAK Server';document.getElementById('deployLead').textContent='The installer will reuse the existing containers and certificates, then finish administrator access and private packages.';try{const response=await api('/api/deploy/resume',{method:'POST',body:JSON.stringify(state)});deploymentJob=response.jobId;document.getElementById('deployActions').innerHTML='';pollJob();}catch(e){deploymentFailed(e)}}
function browserCertificateCard(administrators){
  if(WINDOWS)return '<div class="card"><h3>Install administrator certificate</h3><p style="margin-bottom:13px">Installs the selected administrator identity into the current Windows user Personal store and trusts this deployment CA. Chrome uses the Windows certificate store.</p>'+administrators.map(u=>'<div class="review-row"><span>'+esc(u.name)+'</span><button class="btn" data-install-admin="'+esc(u.name)+'">Install for Chrome / Windows</button></div>').join('')+'<div class="hint">Close every Chrome window and reopen Chrome after installation.</div></div>';
  const link=(name,label)=>'<a class="btn" style="margin:5px" href="/api/jobs/'+deploymentJob+'/browser-certificates/'+encodeURIComponent(name)+'?token='+encodeURIComponent(TOKEN)+'">'+esc(label)+'</a>';
  return '<div class="card"><h3>Browser administrator access</h3><p>Download the deployment CA and your administrator identity. In your browser certificate settings, import the CA under Authorities and the .p12 identity under Your certificates, using its password below. Enable website trust only for this deployment CA after reviewing it, then restart the browser. These downloads do not change Ubuntu system trust.</p>'+link('ca.pem','Download deployment CA')+administrators.map(u=>link(u.name+'.p12','Download '+u.name+' identity')).join('')+'</div>';
}
function deploymentComplete(job){document.getElementById('bar').style.width='100%';document.getElementById('deployTitle').textContent='TAK Server is ready';document.getElementById('deployLead').textContent='The endpoints are listening, administrators are promoted, and enrollment packages are complete.';const r=job.result;const administrators=r.credentials.users.filter(u=>u.administrator);document.getElementById('deployActions').innerHTML='<div class="card"><h3>Connect</h3><div class="review-row"><span>Admin web UI</span><a class="btn" target="_blank" href="'+esc(r.adminUrl)+'">Open admin UI</a></div><div class="review-row"><span>WebTAK</span><a class="btn" target="_blank" href="'+esc(r.webtakUrl)+'">Open WebTAK</a></div><div class="review-row"><span>TAK client connection</span><strong>'+esc(r.clientConnection)+'</strong></div></div>'+browserCertificateCard(administrators)+'<div class="card"><h3>Private downloads</h3><p style="margin-bottom:13px">Store these in an approved secure location.</p>'+r.artifacts.map(a=>'<a class="btn" style="margin:5px" href="/api/jobs/'+deploymentJob+'/artifacts/'+encodeURIComponent(a.name)+'?token='+encodeURIComponent(TOKEN)+'">Download '+esc(a.name)+'</a>').join('')+'</div><div class="card"><h3>Certificate passwords</h3><p style="margin-bottom:13px">Shown only in this local installer session. Copy them now.</p><div class="secret-box"><div class="secret-row"><div><strong>CA / truststore</strong><div class="secret-value">'+esc(r.credentials.sharedCertificatePassword)+'</div></div><button class="copy" data-copy="'+esc(r.credentials.sharedCertificatePassword)+'">Copy</button></div>'+r.credentials.users.map(u=>'<div class="secret-row"><div><strong>'+esc(u.name)+(u.administrator?' · admin':'')+'</strong><div class="secret-value">'+esc(u.certificatePassword)+'</div></div><button class="copy" data-copy="'+esc(u.certificatePassword)+'">Copy</button></div>').join('')+'</div></div><div class="notice">Passwords and private certificate contents were not written to the sanitized installation plan.</div>';document.querySelectorAll('[data-copy]').forEach(b=>b.onclick=async()=>{await navigator.clipboard.writeText(b.dataset.copy);b.textContent='Copied';});document.querySelectorAll('[data-install-admin]').forEach(b=>b.onclick=()=>installAdminCertificate(b));}
async function installAdminCertificate(button){const userName=button.dataset.installAdmin;if(!confirm('Install '+userName+' into your Windows Personal certificate store and trust this deployment CA for the current Windows user?'))return;button.disabled=true;button.innerHTML='<span class="spinner"></span> Installing';try{await api('/api/jobs/'+deploymentJob+'/install-admin-certificate',{method:'POST',body:JSON.stringify({userName})});button.textContent='Installed · restart Chrome';button.classList.add('primary');}catch(error){button.disabled=false;button.textContent='Try installation again';showError(error)}}
if(deploymentJob)step=7;
render();
</script>
</body></html>`;
}
