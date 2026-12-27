const $=s=>document.querySelector(s);let db,currentImage=null,currentName="",rotation=0,filter="original",ocrText="";
const request=indexedDB.open("zhisao-ai-local",2);
request.onupgradeneeded=e=>{db=e.target.result;if(!db.objectStoreNames.contains("docs"))db.createObjectStore("docs",{keyPath:"id",autoIncrement:true})};
request.onsuccess=e=>{db=e.target.result;renderDocs()};
request.onerror=()=>alert("本地数据库无法打开，请使用最新版 Chrome 或 Edge。");
function tx(mode="readonly"){return db.transaction("docs",mode).objectStore("docs")}
function loadFile(file){if(!file)return;currentName=file.name||"扫描文件";rotation=0;filter="original";ocrText="";const img=new Image();img.onload=()=>{currentImage=img;$("#filename").textContent=currentName;$("#editor").classList.remove("hidden");draw();window.scrollTo({top:$("#editor").offsetTop-80,behavior:"smooth"})};img.onerror=()=>alert("图片读取失败，请换一张图片。");img.src=URL.createObjectURL(file)}
$("#camera").onchange=e=>{loadFile(e.target.files[0]);e.target.value=""};
$("#picker").onchange=e=>{const files=[...e.target.files];if(files.length>1){batchSave(files);e.target.value="";return}loadFile(files[0]);e.target.value=""};
async function batchSave(files){if(!db)return;let done=0;for(const file of files){if(!file.type.startsWith("image/"))continue;await new Promise(resolve=>{const r=tx("readwrite").add({name:file.name,blob:file,created:Date.now(),category:"未分类",ocrText:""});r.onsuccess=()=>{done++;resolve()};r.onerror=()=>resolve()})}renderDocs();alert("批量导入完成，已保存 "+done+" 张图片到本机。")}
function draw(){if(!currentImage)return;const c=$("#canvas"),ctx=c.getContext("2d");let w=currentImage.naturalWidth,h=currentImage.naturalHeight;if(rotation%180)[w,h]=[h,w];const scale=Math.min(1,1800/Math.max(w,h));c.width=Math.round(w*scale);c.height=Math.round(h*scale);ctx.save();ctx.translate(c.width/2,c.height/2);ctx.rotate(rotation*Math.PI/180);const dw=Math.round(currentImage.naturalWidth*scale),dh=Math.round(currentImage.naturalHeight*scale);ctx.drawImage(currentImage,-dw/2,-dh/2,dw,dh);ctx.restore();if(filter!=="original"){const d=ctx.getImageData(0,0,c.width,c.height),a=d.data;for(let i=0;i<a.length;i+=4){let v=.299*a[i]+.587*a[i+1]+.114*a[i+2];if(filter==="gray"){a[i]=a[i+1]=a[i+2]=v}else if(filter==="bw"){v=v>155?255:Math.max(0,v-20);a[i]=a[i+1]=a[i+2]=v}else{v=Math.max(0,Math.min(255,(v-128)*1.35+128));a[i]=a[i+1]=a[i+2]=v}}ctx.putImageData(d,0,0)}}
document.querySelectorAll("[data-filter]").forEach(b=>b.onclick=()=>{filter=b.dataset.filter;document.querySelectorAll("[data-filter]").forEach(x=>x.classList.toggle("selected",x===b));draw()});

async function loadOpenCV(){
 if(window.cv&&window.cv.Mat)return window.cv;
 if(!window.__cvPromise){
  window.__cvPromise=new Promise((resolve,reject)=>{
   const script=document.createElement("script");
   script.async=true;script.src="https://docs.opencv.org/4.x/opencv.js";
   script.onload=()=>{if(window.cv&&window.cv.Mat){resolve(window.cv);return}
    window.cv.onRuntimeInitialized=()=>resolve(window.cv);
    const start=Date.now();const timer=setInterval(()=>{if(window.cv&&window.cv.Mat){clearInterval(timer);resolve(window.cv)}else if(Date.now()-start>45000){clearInterval(timer);reject(Error("OpenCV 初始化超时"))}},250);
   };
   script.onerror=()=>reject(Error("OpenCV 下载失败"));document.head.append(script);
  });
 }
 return window.__cvPromise;
}
function orderCorners(points){
 const sums=points.map(p=>p.x+p.y),diffs=points.map(p=>p.y-p.x);
 return [points[sums.indexOf(Math.min(...sums))],points[diffs.indexOf(Math.min(...diffs))],points[sums.indexOf(Math.max(...sums))],points[diffs.indexOf(Math.max(...diffs))]];
}
$("#autoCrop")?.addEventListener("click",async()=>{
 const button=$("#autoCrop");if(!currentImage)return;
 button.disabled=true;button.textContent="正在检测纸张…";
 let src,gray,blur,edges,contours,hierarchy,approx,best;
 try{
  const cv=await loadOpenCV(),canvas=$("#canvas");
  src=cv.imread(canvas);gray=new cv.Mat();blur=new cv.Mat();edges=new cv.Mat();contours=new cv.MatVector();hierarchy=new cv.Mat();
  cv.cvtColor(src,gray,cv.COLOR_RGBA2GRAY);cv.GaussianBlur(gray,blur,new cv.Size(5,5),0);
  cv.Canny(blur,edges,55,160);const kernel=cv.Mat.ones(3,3,cv.CV_8U);cv.dilate(edges,edges,kernel);kernel.delete();
  cv.findContours(edges,contours,hierarchy,cv.RETR_LIST,cv.CHAIN_APPROX_SIMPLE);
  let bestArea=0;
  for(let i=0;i<contours.size();i++){
   const cnt=contours.get(i),peri=cv.arcLength(cnt,true),poly=new cv.Mat();
   cv.approxPolyDP(cnt,poly,0.02*peri,true);
   const area=Math.abs(cv.contourArea(poly));
   if(poly.rows===4&&area>bestArea&&area>canvas.width*canvas.height*0.12&&cv.isContourConvex(poly)){
    bestArea=area;if(best)best.delete();best=poly;poly=null;
   }
   cnt.delete();if(poly)poly.delete();
  }
  if(!best)throw Error("没有检测到清晰的四边形纸张边缘");
  const pts=[];for(let i=0;i<4;i++)pts.push({x:best.data32S[i*2],y:best.data32S[i*2+1]});
  const p=orderCorners(pts),width=Math.max(Math.hypot(p[2].x-p[3].x,p[2].y-p[3].y),Math.hypot(p[1].x-p[0].x,p[1].y-p[0].y));
  const height=Math.max(Math.hypot(p[1].x-p[2].x,p[1].y-p[2].y),Math.hypot(p[0].x-p[3].x,p[0].y-p[3].y));
  const outW=Math.max(1,Math.round(width)),outH=Math.max(1,Math.round(height));
  const from=cv.matFromArray(4,1,cv.CV_32FC2,[p[0].x,p[0].y,p[1].x,p[1].y,p[2].x,p[2].y,p[3].x,p[3].y]);
  const to=cv.matFromArray(4,1,cv.CV_32FC2,[0,0,outW-1,0,outW-1,outH-1,0,outH-1]);
  const transform=cv.getPerspectiveTransform(from,to),warped=new cv.Mat();
  cv.warpPerspective(src,warped,transform,new cv.Size(outW,outH),cv.INTER_CUBIC,cv.BORDER_REPLICATE);
  const resultCanvas=document.createElement("canvas");resultCanvas.width=outW;resultCanvas.height=outH;cv.imshow(resultCanvas,warped);
  const display=$("#canvas"),ctx=display.getContext("2d");const scale=Math.min(1,1800/Math.max(outW,outH));
  display.width=Math.round(outW*scale);display.height=Math.round(outH*scale);ctx.drawImage(resultCanvas,0,0,display.width,display.height);
  from.delete();to.delete();transform.delete();warped.delete();best.delete();
  rotation=0;filter="original";document.querySelectorAll("[data-filter]").forEach(x=>x.classList.toggle("selected",x.dataset.filter==="original"));
  button.textContent="矫正完成";
 }catch(err){alert("自动裁边未成功："+(err.message||"请尝试让纸张四角完整入镜，并保持背景与纸张有明显反差。"));button.textContent="自动裁边 / 透视矫正"}
 finally{[src,gray,blur,edges,contours,hierarchy,approx,best].forEach(x=>{if(x){try{x.delete()}catch(_){}}});button.disabled=false}
});

$("#rotate").onclick=()=>{rotation=(rotation+90)%360;draw()};$("#closeEditor").onclick=()=>$("#editor").classList.add("hidden");
$("#save").onclick=()=>{$("#canvas").toBlob(blob=>{if(!blob){alert("图片处理失败。");return}const r=tx("readwrite").add({name:currentName,blob,created:Date.now(),category:"未分类",ocrText});r.onsuccess=()=>{renderDocs();$("#editor").classList.add("hidden");alert("已保存到本机。")};r.onerror=()=>alert("保存失败，请检查浏览器存储空间。")},"image/jpeg",.92)};
function escapeHtml(s){return String(s||"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function downloadBlob(blob,name){const a=document.createElement("a"),u=URL.createObjectURL(blob);a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),1500)}
function renderDocs(){if(!db)return;tx().getAll().onsuccess=e=>{const docs=e.target.result;$("#count").textContent=docs.length+" 份";$("#makePdf").disabled=!docs.length;const area=$("#documents"),q=($("#searchDocs")?.value||"").toLowerCase();const visible=docs.filter(d=>(d.name+" "+(d.ocrText||"")+" "+(d.category||"")).toLowerCase().includes(q));if(!visible.length){area.innerHTML='<div class="empty"><div>▤</div><b>没有找到文档</b><p>试试其他关键词，或导入新的扫描图片。</p></div>';return}area.innerHTML="";visible.sort((a,b)=>b.created-a.created).forEach(d=>{const url=URL.createObjectURL(d.blob),el=document.createElement("article");el.className="doc";el.innerHTML=`<img src="${url}"><div class="doc-info"><b title="${escapeHtml(d.name)}">${escapeHtml(d.name)}</b><small>${new Date(d.created).toLocaleString()} · ${escapeHtml(d.category||"未分类")}</small><div class="doc-buttons"><button data-open="${d.id}">下载</button><button data-rename="${d.id}">改名</button><button data-del="${d.id}">删除</button></div>${d.ocrText?'<small class="ocr-ready">已识别文字</small>':''}</div>`;area.append(el)});area.querySelectorAll("[data-open]").forEach(b=>b.onclick=()=>{const d=visible.find(x=>x.id==b.dataset.open);downloadBlob(d.blob,d.name.replace(/\.[^.]+$/,"")+".jpg")});area.querySelectorAll("[data-del]").forEach(b=>b.onclick=()=>{if(confirm("确定删除这份本地文件？")){const r=tx("readwrite").delete(Number(b.dataset.del));r.onsuccess=renderDocs}});area.querySelectorAll("[data-rename]").forEach(b=>b.onclick=()=>{const d=visible.find(x=>x.id==b.dataset.rename),name=prompt("输入新的文件名称",d.name);if(name?.trim()){d.name=name.trim();const r=tx("readwrite").put(d);r.onsuccess=renderDocs}})}}
$("#searchDocs")?.addEventListener("input",renderDocs);
async function ensureTesseract(){if(window.Tesseract)return window.Tesseract;await new Promise((resolve,reject)=>{const s=document.createElement("script");s.src="https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js";s.onload=resolve;s.onerror=reject;document.head.append(s)});return window.Tesseract}
$("#runOcr")?.addEventListener("click",async()=>{if(!currentImage)return;const b=$("#runOcr");b.disabled=true;b.textContent="正在识别…";try{const T=await ensureTesseract();const result=await T.recognize($("#canvas"),$("#ocrLang")?.value||"chi_sim+eng",{logger:m=>{if(m.status==="recognizing text")b.textContent="识别中 "+Math.round(m.progress*100)+"%"}});ocrText=result.data.text||"";$("#ocrResult").value=ocrText;$("#ocrResultWrap").classList.remove("hidden");b.textContent="识别完成（保存时一并保存）"}catch(err){alert("OCR 加载或识别失败，请检查网络后重试。");b.textContent="识别文字"}finally{b.disabled=false}});
$("#saveOcr")?.addEventListener("click",()=>{ocrText=$("#ocrResult").value;alert("文字已暂存，点击“保存到本机”即可连同扫描图片保存。")});
$("#backup")?.addEventListener("click",()=>{tx().getAll().onsuccess=e=>{const docs=e.target.result;Promise.all(docs.map(d=>new Promise(resolve=>{const fr=new FileReader();fr.onload=()=>resolve({...d,blobData:fr.result,blob:undefined});fr.onerror=()=>resolve(null);fr.readAsDataURL(d.blob)}))).then(rows=>{const payload={format:"zhisao-backup-v1",created:new Date().toISOString(),documents:rows.filter(Boolean)};downloadBlob(new Blob([JSON.stringify(payload)],{type:"application/json"}),"zhisao-ai-backup.json")})}});
$("#restore")?.addEventListener("change",e=>{const f=e.target.files[0];if(!f)return;const fr=new FileReader();fr.onload=()=>{try{const data=JSON.parse(fr.result);if(data.format!=="zhisao-backup-v1"||!Array.isArray(data.documents))throw Error();let n=0;const store=tx("readwrite");data.documents.forEach(d=>{const raw=atob(d.blobData.split(",")[1]),arr=new Uint8Array(raw.length);for(let i=0;i<raw.length;i++)arr[i]=raw.charCodeAt(i);const blob=new Blob([arr],{type:d.blobData.match(/^data:([^;]+)/)?.[1]||"image/jpeg"});store.add({name:d.name,blob,created:d.created||Date.now(),category:d.category||"恢复文件",ocrText:d.ocrText||""});n++});store.transaction.oncomplete=()=>{renderDocs();alert("恢复完成："+n+" 份文件。")}}catch(err){alert("备份文件格式不正确或已损坏。")}};fr.readAsText(f);e.target.value=""});
$("#makePdf").onclick=()=>{tx().getAll().onsuccess=e=>{const docs=e.target.result;if(!docs.length)return;const win=window.open("","_blank");if(!win){alert("请允许弹出窗口后重试。");return}const urls=docs.map(d=>URL.createObjectURL(d.blob));win.document.write('<html><head><title>智扫 AI PDF</title><style>@page{margin:12mm}body{margin:0}section{page-break-after:always;height:270mm;display:flex;align-items:center;justify-content:center}img{max-width:100%;max-height:100%;object-fit:contain}</style></head><body>'+urls.map(u=>`<section><img src="${u}"></section>`).join("")+'<script>window.onload=()=>setTimeout(()=>window.print(),500)<\\/script></body></html>');win.document.close()}};
if("serviceWorker"in navigator)window.addEventListener("load",()=>navigator.serviceWorker.register("./sw.js").catch(()=>{}));
