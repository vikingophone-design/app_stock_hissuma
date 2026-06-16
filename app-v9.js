const STORE_KEY='hissuma_stock_v8_real_stable';
const DB_NAME='hissuma_stock_v9_indexeddb';
const DB_VERSION=1;
let productsCache=[];
let dbReady=false;
const groups=['Inversores','Paneles solares','Baterías','Bombas de calor','Controladores','Termotanques solares','Luminarias','Repuestos','Devolución Mercado Libre','Otros'];
const statuses=['Pendiente de revisión','En diagnóstico','Esperando repuesto','En reparación','Reparado','Testeado OK','No reparable','Para repuesto','Devuelto al cliente','Reingresado a stock','Baja'];
const sectors=['Laboratorio','Servicio técnico','Post venta','Garantías','Depósito','Repuestos','Mesa técnica 1','Mesa técnica 2'];
const priorities=['Baja','Media','Alta','Urgente'];
let currentType='Producto no conforme', photos=[], pdfData=null, quickFilter='Todos', qrScanner=null;
const $=id=>document.getElementById(id);

function getProducts(){return productsCache}
async function saveProductsAsync(x){
 productsCache=Array.isArray(x)?x:[];
 try{
   const db=await openDB();
   await putDB('products',productsCache);
 }catch(err){
   console.error('IndexedDB save error',err);
   alert('No se pudo guardar en la base local ampliada. Exportá backup JSON y avisame este error: '+(err?.message||err));
 }
}
function saveProducts(x){saveProductsAsync(x)}
function openDB(){
 return new Promise((resolve,reject)=>{
   if(!('indexedDB' in window)) return reject(new Error('IndexedDB no disponible'));
   const req=indexedDB.open(DB_NAME,DB_VERSION);
   req.onupgradeneeded=e=>{
     const db=e.target.result;
     if(!db.objectStoreNames.contains('data')) db.createObjectStore('data');
   };
   req.onsuccess=()=>resolve(req.result);
   req.onerror=()=>reject(req.error);
 });
}
function getDB(key){
 return openDB().then(db=>new Promise((resolve,reject)=>{
   const tx=db.transaction('data','readonly');
   const req=tx.objectStore('data').get(key);
   req.onsuccess=()=>resolve(req.result);
   req.onerror=()=>reject(req.error);
 }));
}
function putDB(key,value){
 return new Promise((resolve,reject)=>{
   openDB().then(db=>{
     const tx=db.transaction('data','readwrite');
     tx.oncomplete=()=>resolve();
     tx.onerror=()=>reject(tx.error);
     tx.objectStore('data').put(value,key);
   }).catch(reject);
 });
}
async function loadProducts(){
 let fromDB=[];
 try{fromDB=await getDB('products')||[]}catch(e){console.warn(e)}
 productsCache=Array.isArray(fromDB)?fromDB:[];
 const legacy=localStorage.getItem(STORE_KEY);
 if(!productsCache.length && legacy){
   try{
     const old=JSON.parse(legacy)||[];
     if(Array.isArray(old) && old.length){
       productsCache=old;
       await putDB('products',productsCache);
       localStorage.removeItem(STORE_KEY);
     }
   }catch(e){console.warn('No se pudo migrar localStorage',e)}
 }
 dbReady=true;
}
async function startApp(){
 try{
   await loadProducts();
 }catch(e){
   console.error('No se pudo iniciar IndexedDB',e);
   alert('No se pudo abrir la base local ampliada. Probá actualizar la página o avisame el error: '+(e?.message||e));
 }
 init();
}

function fillSelect(el,arr,all=false){el.innerHTML='';if(all)el.add(new Option('Todos','Todos'));arr.forEach(x=>el.add(new Option(x,x)))}
function init(){
 fillSelect($('groupInput'),groups);fillSelect($('statusInput'),statuses);fillSelect($('sectorInput'),sectors);fillSelect($('priorityInput'),priorities);fillSelect($('filterGroup'),groups,true);fillSelect($('filterStatus'),statuses,true);
 document.querySelectorAll('.nav-btn').forEach(b=>b.onclick=()=>showView(b.dataset.view));
 document.querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>showView(b.dataset.go));
 document.querySelectorAll('[data-filter]').forEach(b=>b.onclick=()=>{quickFilter=b.dataset.filter;showView('stock');updateChips();render()});
 $('addNcBtn').onclick=()=>openForm('Producto no conforme');$('newNcBtn').onclick=()=>openForm('Producto no conforme');
 $('addClaimBtn').onclick=()=>openForm('Reclamo de cliente');if($('addMlReturnBtn'))$('addMlReturnBtn').onclick=()=>openMlReturnForm();$('newClaimBtn').onclick=()=>openForm('Reclamo de cliente');
 $('newStockBtn').onclick=()=>openForm('Producto no conforme');
 $('quickExportBtn').onclick=exportCSV;$('exportCsvBtn').onclick=exportCSV;$('exportJsonBtn').onclick=exportJSON;$('importJsonInput').onchange=importJSON;
 $('closeFormBtn').onclick=()=>$('formDialog').close();$('closeDetailBtn').onclick=()=>$('detailDialog').close();
 $('typeNcBtn').onclick=()=>setType('Producto no conforme');$('typeClaimBtn').onclick=()=>setType('Reclamo de cliente');
 $('photosInput').onchange=handlePhotos;$('pdfInput').onchange=handlePDF;$('productForm').onsubmit=saveProduct;
 $('searchInput').oninput=render;$('filterGroup').onchange=render;$('filterStatus').onchange=render;
 document.querySelectorAll('.chip').forEach(b=>b.onclick=()=>{quickFilter=b.dataset.chip;updateChips();render()});
 $('startQrBtn').onclick=startQR;$('stopQrBtn').onclick=stopQR;$('manualQrBtn').onclick=()=>openByQR($('manualQrInput').value);
 render();
}
function showView(view){
 const map={
   home:'viewHome',
   stock:'viewStock',
   noConformes:'viewNoConformes',
   claims:'viewClaims',
   qr:'viewQR',
   reports:'viewReports'
 };

 const targetId=map[view];
 document.querySelectorAll('.view').forEach(v=>v.classList.remove('active'));

 if(!targetId || !$(targetId)){
   alert('No se encontró la pantalla: '+view);
   return;
 }

 $(targetId).classList.add('active');

 document.querySelectorAll('.nav-btn').forEach(b=>{
   b.classList.toggle('active',b.dataset.view===view);
 });

 if(view!=='qr') stopQR();

 window.scrollTo({top:0,behavior:'smooth'});
 render();
}

function cap(v){return v.charAt(0).toUpperCase()+v.slice(1)}
function updateChips(){document.querySelectorAll('.chip').forEach(b=>b.classList.toggle('active',b.dataset.chip===quickFilter))}
function setType(t){
 currentType=t;
 const claim=t==='Reclamo de cliente';
 $('typeNcBtn').classList.toggle('active',!claim);
 $('typeClaimBtn').classList.toggle('active',claim);
 $('claimFields').classList.toggle('hidden',!claim);
 $('formTitle').textContent=claim?'Nuevo reclamo':'Nuevo no conforme';
 const own=$('ownershipInput');
 if(own) own.value=claim?'Producto de cliente':'Producto interno HISSUMA';
}
function resetForm(){$('productForm').reset();$('editingId').value='';photos=[];pdfData=null;$('photoPreview').innerHTML='';$('pdfName').textContent='Sin PDF adjunto';$('groupInput').value=groups[0];$('statusInput').value=statuses[0];$('sectorInput').value=sectors[0];$('priorityInput').value='Media';if($('ownershipInput'))$('ownershipInput').value='Producto interno HISSUMA';setType('Producto no conforme')}

function openMlReturnForm(){
 openForm('Producto no conforme');
 setTimeout(()=>{
   if($('groupInput')) $('groupInput').value='Devolución Mercado Libre';
   if($('statusInput')) $('statusInput').value='Pendiente de revisión';
   if($('ownershipInput')) $('ownershipInput').value='Producto interno HISSUMA';
   if($('notesInput') && !$('notesInput').value) $('notesInput').value='Devolución Mercado Libre. Evaluar estado para reingreso a stock.';
 },50);
}

function openForm(type,p=null){resetForm();setType(type);if(p){$('editingId').value=p.id;setType(p.type);$('formTitle').textContent='Editar '+p.internalId;$('nameInput').value=p.name||'';$('codeInput').value=p.code||'';$('serialInput').value=p.serial||'';$('brandInput').value=p.brand||'';$('modelInput').value=p.model||'';$('groupInput').value=p.group||groups[0];$('statusInput').value=p.status||statuses[0];$('sectorInput').value=p.sector||sectors[0];$('priorityInput').value=p.priority||'Media';if($('ownershipInput'))$('ownershipInput').value=p.ownership||(p.type==='Reclamo de cliente'?'Producto de cliente':'Producto interno HISSUMA');$('locationInput').value=p.location||'';$('notesInput').value=p.notes||'';$('clientInput').value=p.client||'';$('contactInput').value=p.contact||'';$('reasonInput').value=p.reason||'';$('diagnosisInput').value=p.diagnosis||'';$('repairInput').value=p.repair||'';$('resultInput').value=p.result||'';$('timelineInput').value=(p.timeline||[]).map(x=>x.text).join('\\n');$('partsInput').value=(p.parts||[]).join('\\n');photos=p.photos||[];pdfData=p.pdf||null;$('pdfName').textContent=pdfData?.name||'Sin PDF adjunto';previewPhotos()}$('formDialog').showModal()}
function nextId(type){const pre=type==='Reclamo de cliente'?'HIS-REC':'HIS-NC';const n=getProducts().filter(p=>(p.internalId||'').startsWith(pre)).length+1;return pre+'-'+String(n).padStart(5,'0')}
function val(id){return $(id).value.trim()} function lines(t){return t.split('\\n').map(x=>x.trim()).filter(Boolean)}
async function handlePhotos(e){const files=[...e.target.files].slice(0,4);for(const f of files){photos.push(await compressImg(f))}photos=photos.slice(0,4);previewPhotos()}
function compressImg(file){return new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>{const im=new Image();im.onload=()=>{const s=Math.min(1,900/Math.max(im.width,im.height));const c=document.createElement('canvas');c.width=im.width*s;c.height=im.height*s;c.getContext('2d').drawImage(im,0,0,c.width,c.height);res(c.toDataURL('image/jpeg',.72))};im.onerror=rej;im.src=r.result};r.onerror=rej;r.readAsDataURL(file)})}
function previewPhotos(){$('photoPreview').innerHTML=photos.map(x=>`<img src="${x}">`).join('')}
function handlePDF(e){const f=e.target.files[0];pdfData=f?{name:f.name,size:f.size,date:new Date().toISOString()}:null;$('pdfName').textContent=pdfData?.name||'Sin PDF adjunto'}
async function saveProduct(e){e.preventDefault();const arr=[...getProducts()],id=$('editingId').value,old=id?arr.find(x=>String(x.id)===id):null,now=new Date().toISOString();const timelineLines=lines(val('timelineInput'));const product={id:old?.id||Date.now(),internalId:old?.internalId||nextId(currentType),type:currentType,name:val('nameInput'),code:val('codeInput'),serial:val('serialInput'),brand:val('brandInput'),model:val('modelInput'),group:$('groupInput').value,status:$('statusInput').value,sector:$('sectorInput').value,priority:$('priorityInput').value,ownership:($('ownershipInput')?$('ownershipInput').value:(currentType==='Reclamo de cliente'?'Producto de cliente':'Producto interno HISSUMA')),location:val('locationInput'),notes:val('notesInput'),photos,client:currentType==='Reclamo de cliente'?val('clientInput'):'',contact:currentType==='Reclamo de cliente'?val('contactInput'):'',reason:currentType==='Reclamo de cliente'?val('reasonInput'):'',diagnosis:currentType==='Reclamo de cliente'?val('diagnosisInput'):'',repair:currentType==='Reclamo de cliente'?val('repairInput'):'',result:currentType==='Reclamo de cliente'?val('resultInput'):'',pdf:currentType==='Reclamo de cliente'?pdfData:null,timeline:timelineLines.length?timelineLines.map((text,i)=>({date:old?.timeline?.[i]?.date||now,text})):[{date:now,text:old?'Registro actualizado':'Ingresado al laboratorio'}],parts:lines(val('partsInput')),createdAt:old?.createdAt||now,updatedAt:now};if(old)arr[arr.findIndex(x=>x.id===old.id)]=product;else arr.unshift(product);await saveProductsAsync(arr);$('formDialog').close();render()}
function filtered(){
 const q=normalizeText(val('searchInput'));
 const g=$('filterGroup').value;
 const s=$('filterStatus').value;

 return getProducts().filter(p=>{
   const searchable=[
     p.internalId,
     p.name,
     p.client,
     p.code,
     p.serial,
     p.brand,
     p.model,
     p.location,
     p.sector,
     p.status,
     p.group,
     p.priority,
     p.ownership,
     p.notes,
     p.reason,
     p.diagnosis
   ].map(x=>normalizeText(x)).join(' ');

   const qm=!q || searchable.includes(q);
   const gm=g==='Todos'||p.group===g;
   const sm=s==='Todos'||p.status===s;
   const qfm=quickFilter==='Todos'||(quickFilter==='Urgente'?p.priority==='Urgente':p.status===quickFilter);

   return qm&&gm&&sm&&qfm;
 });
}

function normalizeText(value){
 return String(value||'')
   .toLowerCase()
   .normalize('NFD')
   .replace(/[\\u0300-\\u036f]/g,'')
   .trim();
}

function render(){const a=getProducts();$('totalCount').textContent=a.length;$('pendingCount').textContent=a.filter(p=>['Pendiente de revisión','En diagnóstico','Esperando repuesto','En reparación'].includes(p.status)).length;$('claimCount').textContent=a.filter(p=>p.type==='Reclamo de cliente').length;$('readyCount').textContent=a.filter(p=>['Reparado','Testeado OK','Reingresado a stock'].includes(p.status)).length;const recent=[...a].sort((x,y)=>score(y)-score(x)).slice(0,5);renderList('recentList',recent);renderList('stockList',filtered());renderList('ncList',a.filter(p=>p.type==='Producto no conforme'));renderList('claimList',a.filter(p=>p.type==='Reclamo de cliente'));summary(a)}
function score(p){return({Urgente:100,Alta:70,Media:40,Baja:10}[p.priority]||0)+new Date(p.updatedAt||0).getTime()/1e12}
function renderList(id,a){const el=$(id);if(!a.length){el.innerHTML='<div class="empty">No hay registros.</div>';return}el.innerHTML=a.map(p=>`<article class="item-card"><div class="item-thumb">${p.photos?.[0]?`<img src="${p.photos[0]}">`:(p.type==='Reclamo de cliente'?'♙':'▣')}</div><div class="item-info"><h3>${esc(p.name)}</h3><p><b>${esc(p.internalId)}</b> · ${esc(p.ownership || (p.type==='Reclamo de cliente'?'Producto de cliente':'Producto interno HISSUMA'))}</p><p>${esc(p.client ? 'Cliente: '+p.client : p.group)} · ${esc(p.location||'Sin ubicación')}</p></div><span class="badge ${badgeClass(p)}">${esc(label(p))}</span><div class="item-actions"><button class="view-btn" onclick="viewProduct(${p.id})">Ver</button><button class="edit-btn" onclick="editProduct(${p.id})">Editar</button><button class="delete-btn" onclick="deleteProduct(${p.id})">Borrar</button></div></article>`).join('')}
function label(p){return p.priority==='Urgente'?'Urgente':p.priority==='Alta'?'Alta':p.status}
function badgeClass(p){if(['Urgente','Alta'].includes(p.priority)||['No reparable','Baja'].includes(p.status))return'red';if(['Pendiente de revisión','En diagnóstico','Esperando repuesto','En reparación'].includes(p.status))return'orange';if(['Reparado','Testeado OK','Reingresado a stock','Devuelto al cliente'].includes(p.status))return'green';return'blue'}
function editProduct(id){const p=getProducts().find(x=>x.id===id);if(p)openForm(p.type,p)}
async function deleteProduct(id){if(!confirm('¿Eliminar este ítem?'))return;await saveProductsAsync(getProducts().filter(x=>x.id!==id));render()}
function qrUrl(v){return 'https://api.qrserver.com/v1/create-qr-code/?size=300x300&margin=12&data='+encodeURIComponent(v)+'&t='+Date.now()}
function viewProduct(id){const p=getProducts().find(x=>x.id===id);if(!p)return;const qr='HISSUMA-STOCK:'+p.internalId,rows=[['ID interno',p.internalId],['Tipo',p.type],['Propiedad',p.ownership || (p.type==='Reclamo de cliente'?'Producto de cliente':'Producto interno HISSUMA')],['Grupo',p.group],['Estado',p.status],['Prioridad',p.priority],['Sector',p.sector],['Código',p.code],['Marca',p.brand],['Modelo',p.model],['Serie',p.serial],['Ubicación',p.location],['Cliente',p.client],['Contacto',p.contact],['Motivo',p.reason],['Diagnóstico',p.diagnosis],['Reparación',p.repair],['Resultado',p.result],['Informe PDF',p.pdf?.name],['Ingreso',fmt(p.createdAt)],['Actualización',fmt(p.updatedAt)],['Observaciones',p.notes]].filter(x=>x[1]);$('detailContent').innerHTML=`<div class="detail-title"><div class="big-thumb">${p.photos?.[0]?`<img src="${p.photos[0]}">`:'▣'}</div><div><h2>${esc(p.name)}</h2><p class="muted">${esc(p.internalId)} · ${esc(p.status)}</p></div></div>${p.photos?.length?`<div class="detail-photos">${p.photos.map(x=>`<img src="${x}">`).join('')}</div>`:''}<div class="qr-box"><img id="qrImageDirect" class="qr-image" src="${qrUrl(qr)}" alt="QR"><strong>${esc(qr)}</strong><p id="qrStatusMsg" class="muted">QR generado para este producto</p><a class="secondary-btn" style="display:block;text-decoration:none" target="_blank" href="${qrUrl(qr)}">Abrir/descargar QR</a></div><hr><h3>Datos técnicos</h3><div class="detail-grid">${rows.map(x=>`<div class="detail-row"><strong>${esc(x[0])}</strong><span>${esc(x[1])}</span></div>`).join('')}</div><hr><h3>Timeline</h3><div class="timeline">${(p.timeline||[]).map(t=>`<div class="timeline-item"><div class="dot"></div><div class="timeline-card"><b>${esc(t.text)}</b><small>${fmt(t.date)}</small></div></div>`).join('')||'<div class="empty">Sin historial.</div>'}</div><hr><h3>Repuestos</h3><div class="detail-grid">${(p.parts||[]).map(x=>`<div class="detail-row"><strong>Usado</strong><span>${esc(x)}</span></div>`).join('')||'<div class="empty">Sin repuestos.</div>'}</div>`;$('detailDialog').showModal();
setTimeout(()=>{
 const img=document.getElementById('qrImageDirect');
 const msg=document.getElementById('qrStatusMsg');
 if(img && msg){
   img.onerror=()=>{msg.textContent='No cargó la imagen QR. Tocá Abrir/descargar QR o revisá internet.'};
   img.onload=()=>{msg.textContent='QR generado correctamente'};
 }
},100);
}
async function startQR(){
 const reader=$('qr-reader');
 if(reader){
   reader.innerHTML='';
 }

 if(!window.Html5Qrcode){
   alert('No cargó el lector QR. Usá búsqueda manual o revisá internet.');
   return;
 }

 if(qrScanner) return;

 try{
   qrScanner=new Html5Qrcode('qr-reader');

   await qrScanner.start(
     {facingMode:'environment'},
     {fps:10,qrbox:{width:250,height:250}},
     txt=>{
       openByQR(txt);
       stopQR();
     },
     err=>{}
   );
 }catch(e){
   alert('No se pudo abrir la cámara. Revisá permisos de Safari/HTTPS o usá búsqueda manual.');
   qrScanner=null;
 }
}

async function stopQR(){if(!qrScanner)return;try{await qrScanner.stop();await qrScanner.clear()}catch(e){}qrScanner=null}
function openByQR(v){const id=String(v||'').replace('HISSUMA-STOCK:','').trim();const p=getProducts().find(x=>x.internalId===id);if(!p)return alert('No se encontró: '+id);viewProduct(p.id)}
function summary(a){const rows=[['Total laboratorio',a.length],['No conformes',a.filter(p=>p.type==='Producto no conforme').length],['Reclamos',a.filter(p=>p.type==='Reclamo de cliente').length],['Urgentes',a.filter(p=>p.priority==='Urgente').length],['Con fotos',a.filter(p=>(p.photos||[]).length).length],['Reparados / OK',a.filter(p=>['Reparado','Testeado OK'].includes(p.status)).length],['Devoluciones Mercado Libre',a.filter(p=>p.group==='Devolución Mercado Libre').length],['Reingresados a stock',a.filter(p=>p.status==='Reingresado a stock').length]];$('summaryList').innerHTML=rows.map(x=>`<div class="summary-row"><span>${x[0]}</span><strong>${x[1]}</strong></div>`).join('')}
function exportCSV(){const a=getProducts();if(!a.length)return alert('No hay registros');const h=['ID interno','Tipo','Propiedad','Nombre','Código','Marca','Modelo','Serie','Grupo','Estado','Prioridad','Sector','Ubicación','Cliente','Contacto','Motivo','Diagnóstico','Reparación','Resultado','PDF','Fotos','Timeline','Repuestos','Ingreso','Actualización','Observaciones'];const rows=a.map(p=>[p.internalId,p.type,(p.ownership || (p.type==='Reclamo de cliente'?'Producto de cliente':'Producto interno HISSUMA')),p.name,p.code,p.brand,p.model,p.serial,p.group,p.status,p.priority,p.sector,p.location,p.client,p.contact,p.reason,p.diagnosis,p.repair,p.result,p.pdf?.name||'',(p.photos||[]).length,(p.timeline||[]).map(t=>t.text).join(' | '),(p.parts||[]).join(' | '),p.createdAt,p.updatedAt,p.notes]);download(new Blob([[h,...rows].map(r=>r.map(c=>`"${String(c||'').replaceAll('"','""')}"`).join(',')).join('\\n')],{type:'text/csv'}),'hissuma_stock.csv')}
function exportJSON(){const backup={app:'HISSUMA_STOCK',version:'V9_INDEXEDDB_ESPACIO_AMPLIADO',exportedAt:new Date().toISOString(),products:getProducts()};download(new Blob([JSON.stringify(backup,null,2)],{type:'application/json'}),'hissuma_backup.json')}
function importJSON(e){const f=e.target.files[0];if(!f)return;const r=new FileReader();r.onload=async()=>{try{const b=JSON.parse(r.result);if(!Array.isArray(b.products))return alert('Backup inválido');const migrated=b.products.map(p=>({
 ...p,
 ownership:p.ownership || (p.type==='Reclamo de cliente'?'Producto de cliente':'Producto interno HISSUMA')
}));
if(confirm('Aceptar: reemplazar base actual. Cancelar: sumar al stock actual.'))await saveProductsAsync(migrated);else await saveProductsAsync([...migrated,...getProducts()]);alert('Backup importado');render();showView('stock')}catch{alert('No se pudo importar')}};r.readAsText(f)}
function download(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();URL.revokeObjectURL(url)}
function fmt(v){if(!v)return'';try{return new Date(v).toLocaleString('es-AR')}catch{return v}}
function esc(v){return String(v||'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'","&#039;")}
startApp();

// V8.2 QR FIX: refuerzo de navegación para iPhone/Safari
setTimeout(()=>{
  const qrButtons=[
    document.getElementById('navQrBtn'),
    document.getElementById('homeQrBtn'),
    ...document.querySelectorAll('[data-go="qr"]')
  ].filter(Boolean);

  qrButtons.forEach(btn=>{
    btn.onclick=(e)=>{
      e.preventDefault();
      e.stopPropagation();
      showView('qr');
    };
  });
},300);
