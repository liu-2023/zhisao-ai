const $=s=>document.querySelector(s);let db,currentImage=null,workingSource=null,currentName="",rotation=0,filter="original",ocrText="";
const request=indexedDB.open("zhisao-ai-local",3);
request.onupgradeneeded=e=>{db=e.target.result;if(!db.objectStoreNames.contains("docs"))db.createObjectStore("docs",{keyPath:"id",autoIncrement:true});if(!db.objectStoreNames.contains("pdfs"))db.createObjectStore("pdfs",{keyPath:"id",autoIncrement:true})};
request.onsuccess=e=>{db=e.target.result;renderDocs();renderPdfDocs()};
request.onerror=()=>alert("本地数据库无法打开，请使用最新版 Chrome 或 Edge。");
function tx(mode="readonly"){return db.transaction("docs",mode).objectStore("docs")}
function ptx(mode="readonly"){return db.transaction("pdfs",mode).objectStore("pdfs")}
function loadFile(file){if(!file)return;currentName=file.name||"扫描文件";rotation=0;filter="original";ocrText="";workingSource=null;const img=new Image();img.onload=()=>{currentImage=img;$("#filename").textContent=currentName;$("#editor").classList.remove("hidden");draw();window.scrollTo({top:$("#editor").offsetTop-80,behavior:"smooth"})};img.onerror=()=>alert("图片读取失败，请换一张图片。");img.src=URL.createObjectURL(file)}
$("#camera").onchange=e=>{loadFile(e.target.files[0]);e.target.value=""};
$("#examPicker")?.addEventListener("change",e=>{const file=e.target.files?.[0];if(file){loadFile(file);filter="exam";document.querySelectorAll("[data-filter]").forEach(x=>x.classList.toggle("selected",x.dataset.filter==="exam"));draw()}e.target.value="";});
$("#picker").onchange=e=>{const files=[...e.target.files];if(files.length>1){batchSave(files);e.target.value="";return}loadFile(files[0]);e.target.value=""};
async function batchSave(files){if(!db)return;let done=0;for(const file of files){if(!file.type.startsWith("image/"))continue;await new Promise(resolve=>{const r=tx("readwrite").add({name:file.name,blob:file,created:Date.now(),category:"未分类",ocrText:""});r.onsuccess=()=>{done++;resolve()};r.onerror=()=>resolve()})}renderDocs();alert("批量导入完成，已保存 "+done+" 张图片到本机。")}
function sourceSize(source){return {width:source.naturalWidth||source.width,height:source.naturalHeight||source.height}}
function applyCurrentFilter(canvas){
 if(filter==="original")return;
 const ctx=canvas.getContext("2d",{willReadFrequently:true}),w=canvas.width,h=canvas.height,d=ctx.getImageData(0,0,w,h),a=d.data;
 if(filter==="sharpen"){
  const src=new Uint8ClampedArray(a),k=[0,-1,0,-1,5,-1,0,-1,0];
  for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++)for(let c=0;c<3;c++){let sum=0;for(let ky=-1;ky<=1;ky++)for(let kx=-1;kx<=1;kx++)sum+=src[((y+ky)*w+x+kx)*4+c]*k[(ky+1)*3+kx+1];a[(y*w+x)*4+c]=Math.max(0,Math.min(255,sum))}
 }else if(filter==="exam"){
  // Otsu-derived paper cleanup: neutralize colored paper and lift faint background while retaining mid-tone print.
  const hist=new Uint32Array(256);let total=0,sum=0;
  for(let i=0;i<a.length;i+=4){const v=Math.max(0,Math.min(255,Math.round(.299*a[i]+.587*a[i+1]+.114*a[i+2])));hist[v]++;total++;sum+=v}
  let sumB=0,wB=0,maxVariance=-1,threshold=165;
  for(let t=0;t<256;t++){wB+=hist[t];if(!wB)continue;const wF=total-wB;if(!wF)break;sumB+=t*hist[t];const mB=sumB/wB,mF=(sum-sumB)/wF,variance=wB*wF*(mB-mF)*(mB-mF);if(variance>maxVariance){maxVariance=variance;threshold=t}}
  const low=Math.max(25,threshold-58),high=Math.min(250,threshold+48);
  for(let i=0;i<a.length;i+=4){const gray=.299*a[i]+.587*a[i+1]+.114*a[i+2];let v=gray<=low?0:gray>=high?255:Math.round((gray-low)*255/(high-low));a[i]=a[i+1]=a[i+2]=v}
 }else{
  for(let i=0;i<a.length;i+=4){let v=.299*a[i]+.587*a[i+1]+.114*a[i+2];
   if(filter==="gray"){a[i]=a[i+1]=a[i+2]=v}
   else if(filter==="bw"){v=v>155?255:Math.max(0,v-20);a[i]=a[i+1]=a[i+2]=v}
   else if(filter==="shadow"){v=Math.max(0,Math.min(255,(v-105)*1.9+150));a[i]=a[i+1]=a[i+2]=v}
   else{v=Math.max(0,Math.min(255,(v-128)*1.35+128));a[i]=a[i+1]=a[i+2]=v}
  }
 }
 ctx.putImageData(d,0,0);
}
function buildFullCanvas(){
 const source=workingSource||currentImage;if(!source)return null;
 const size=sourceSize(source),limit=Math.min(1,8000/Math.max(size.width,size.height),Math.sqrt(40000000/(size.width*size.height)));
 const w=Math.max(1,Math.round(size.width*limit)),h=Math.max(1,Math.round(size.height*limit));
 const out=document.createElement("canvas");out.width=rotation%180?h:w;out.height=rotation%180?w:h;
 const ctx=out.getContext("2d",{willReadFrequently:true});ctx.save();ctx.translate(out.width/2,out.height/2);ctx.rotate(rotation*Math.PI/180);
 ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality="high";ctx.drawImage(source,-w/2,-h/2,w,h);ctx.restore();applyCurrentFilter(out);return out;
}
function draw(){
 const source=workingSource||currentImage;if(!source)return;
 const size=sourceSize(source),c=$("#canvas"),ctx=c.getContext("2d");
 let w=size.width,h=size.height;if(rotation%180)[w,h]=[h,w];
 const scale=Math.min(1,1800/Math.max(w,h));c.width=Math.max(1,Math.round(w*scale));c.height=Math.max(1,Math.round(h*scale));
 ctx.clearRect(0,0,c.width,c.height);ctx.save();ctx.translate(c.width/2,c.height/2);ctx.rotate(rotation*Math.PI/180);
 ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality="high";
 ctx.drawImage(source,-size.width*scale/2,-size.height*scale/2,size.width*scale,size.height*scale);ctx.restore();applyCurrentFilter(c);
}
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
 let src,fullSrc,gray,blur,edges,contours,hierarchy,approx,best;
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
  const fullCanvas=buildFullCanvas();if(!fullCanvas)throw Error("无法生成高清处理图像");
  const scaleX=fullCanvas.width/canvas.width,scaleY=fullCanvas.height/canvas.height;
  const p=orderCorners(pts).map(q=>({x:q.x*scaleX,y:q.y*scaleY}));
  fullSrc=cv.imread(fullCanvas);
  const width=Math.max(Math.hypot(p[2].x-p[3].x,p[2].y-p[3].y),Math.hypot(p[1].x-p[0].x,p[1].y-p[0].y));
  const height=Math.max(Math.hypot(p[1].x-p[2].x,p[1].y-p[2].y),Math.hypot(p[0].x-p[3].x,p[0].y-p[3].y));
  const outW=Math.max(1,Math.round(width)),outH=Math.max(1,Math.round(height));
  const from=cv.matFromArray(4,1,cv.CV_32FC2,[p[0].x,p[0].y,p[1].x,p[1].y,p[2].x,p[2].y,p[3].x,p[3].y]);
  const to=cv.matFromArray(4,1,cv.CV_32FC2,[0,0,outW-1,0,outW-1,outH-1,0,outH-1]);
  const transform=cv.getPerspectiveTransform(from,to),warped=new cv.Mat();
  cv.warpPerspective(fullSrc,warped,transform,new cv.Size(outW,outH),cv.INTER_CUBIC,cv.BORDER_REPLICATE);
  const resultCanvas=document.createElement("canvas");resultCanvas.width=outW;resultCanvas.height=outH;cv.imshow(resultCanvas,warped);
  workingSource=resultCanvas;
  from.delete();to.delete();transform.delete();warped.delete();best.delete();
  rotation=0;filter="original";document.querySelectorAll("[data-filter]").forEach(x=>x.classList.toggle("selected",x.dataset.filter==="original"));draw();
  button.textContent="高清矫正完成";
 }catch(err){alert("自动裁边未成功："+(err.message||"请尝试让纸张四角完整入镜，并保持背景与纸张有明显反差。"));button.textContent="自动裁边 / 透视矫正"}
 finally{[src,fullSrc,gray,blur,edges,contours,hierarchy,approx,best].forEach(x=>{if(x){try{x.delete()}catch(_){}}});button.disabled=false}
});

$("#rotate").onclick=()=>{rotation=(rotation+90)%360;draw()};$("#closeEditor").onclick=()=>$("#editor").classList.add("hidden");
$("#save").onclick=()=>{const output=buildFullCanvas();if(!output){alert("图片处理失败。");return}output.toBlob(blob=>{if(!blob){alert("图片处理失败。");return}const r=tx("readwrite").add({name:currentName,blob,created:Date.now(),category:"未分类",ocrText,width:output.width,height:output.height});r.onsuccess=()=>{renderDocs();$("#editor").classList.add("hidden");alert("高清原尺寸扫描件已保存到本机。")};r.onerror=()=>alert("保存失败，请检查浏览器存储空间。")},"image/jpeg",.96)};
function escapeHtml(s){return String(s||"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function downloadBlob(blob,name){const a=document.createElement("a"),u=URL.createObjectURL(blob);a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),1500)}

async function loadDocx(){
 if(window.docx)return window.docx;
 if(!window.__docxPromise){
  window.__docxPromise=new Promise((resolve,reject)=>{
   const s=document.createElement("script");s.src="https://cdn.jsdelivr.net/npm/docx@8.5.0/build/index.umd.js";
   s.onload=()=>window.docx?resolve(window.docx):reject(Error("Word组件未能启动"));
   s.onerror=()=>reject(Error("Word组件下载失败"));document.head.append(s);
  });
 }
 return window.__docxPromise;
}
function fileBase(name){return (name||"扫描文档").replace(/\.[^.]+$/,"")||"扫描文档"}
function getDoc(id){return new Promise((resolve,reject)=>{const r=tx().get(Number(id));r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})}
async function exportWord(id,mode){
 try{
  const d=await getDoc(id);if(!d)return;
  const lib=await loadDocx(),children=[];
  children.push(new lib.Paragraph({children:[new lib.TextRun({text:fileBase(d.name),bold:true,size:30})]}));
  if(mode==="text"){
   if(!d.ocrText?.trim()){alert("这份文档还没有OCR文字。请先打开图片进行文字识别并保存，再导出可编辑Word。");return}
   d.ocrText.split(/\r?\n/).forEach(line=>children.push(new lib.Paragraph({children:[new lib.TextRun({text:line||" "})]})));
  }else{
   const bitmap=await createImageBitmap(d.blob);
   const scale=Math.min(1,560/bitmap.width,720/bitmap.height),width=Math.max(1,Math.round(bitmap.width*scale)),height=Math.max(1,Math.round(bitmap.height*scale));
   const imageCanvas=document.createElement("canvas");imageCanvas.width=width;imageCanvas.height=height;
   imageCanvas.getContext("2d").drawImage(bitmap,0,0,width,height);bitmap.close?.();
   const pngBlob=await new Promise(resolve=>imageCanvas.toBlob(resolve,"image/png"));
   if(!pngBlob)throw Error("图片转换为Word格式失败");
   const bytes=new Uint8Array(await pngBlob.arrayBuffer());
   children.push(new lib.Paragraph({children:[new lib.ImageRun({data:bytes,transformation:{width,height},type:"png"})]}));
  }
  const doc=new lib.Document({sections:[{properties:{page:{margin:{top:720,right:720,bottom:720,left:720}}},children}]});
  const blob=await lib.Packer.toBlob(doc);downloadBlob(blob,fileBase(d.name)+(mode==="text"?"-可编辑文字.docx":"-图片版.docx"));
 }catch(err){console.error(err);alert("Word导出失败："+(err.message||"请稍后重试"))}
}
async function exportText(id,kind){
 const d=await getDoc(id);if(!d)return;
 if(!d.ocrText?.trim()){alert("这份文档还没有识别文字，请先运行OCR并保存。");return}
 const text=d.ocrText;
 if(kind==="txt")downloadBlob(new Blob(["\ufeff"+text],{type:"text/plain;charset=utf-8"}),fileBase(d.name)+".txt");
 else{
  const html="<!doctype html><html lang='zh-CN'><meta charset='utf-8'><title>"+escapeHtml(fileBase(d.name))+"</title><body><h1>"+escapeHtml(fileBase(d.name))+"</h1><pre style='white-space:pre-wrap;font:16px/1.8 sans-serif'>"+escapeHtml(text)+"</pre></body></html>";
  downloadBlob(new Blob([html],{type:"text/html;charset=utf-8"}),fileBase(d.name)+".html");
 }
}
async function exportImage(id,format){
 try{
  const d=await getDoc(id);if(!d)return;
  const bitmap=await createImageBitmap(d.blob),canvas=document.createElement("canvas");
  canvas.width=bitmap.width;canvas.height=bitmap.height;canvas.getContext("2d").drawImage(bitmap,0,0);bitmap.close?.();
  const mime={jpg:"image/jpeg",png:"image/png",webp:"image/webp"}[format];
  canvas.toBlob(blob=>{if(!blob){alert("当前浏览器不支持该图片格式。");return}downloadBlob(blob,fileBase(d.name)+"."+format)},mime,0.92);
 }catch(err){alert("图片转换失败："+(err.message||"请重试"))}
}

function renderDocs(){if(!db)return;tx().getAll().onsuccess=e=>{const docs=e.target.result;$("#count").textContent=docs.length+" 份";$("#makePdf").disabled=!docs.length;const area=$("#documents"),q=($("#searchDocs")?.value||"").toLowerCase();const visible=docs.filter(d=>(d.name+" "+(d.ocrText||"")+" "+(d.category||"")).toLowerCase().includes(q));if(!visible.length){area.innerHTML='<div class="empty"><div>▤</div><b>没有找到文档</b><p>试试其他关键词，或导入新的扫描图片。</p></div>';return}area.innerHTML="";visible.sort((a,b)=>b.created-a.created).forEach(d=>{const url=URL.createObjectURL(d.blob),el=document.createElement("article");el.className="doc";el.innerHTML=`<img src="${url}"><div class="doc-info"><b title="${escapeHtml(d.name)}">${escapeHtml(d.name)}</b><small>${new Date(d.created).toLocaleString()} · ${escapeHtml(d.category||"未分类")}</small><div class="doc-buttons"><button data-open="${d.id}">下载</button><button data-wordtext="${d.id}">Word文字</button><button data-wordimage="${d.id}">Word图片</button></div><div class="doc-buttons"><button data-txt="${d.id}">TXT</button><button data-html="${d.id}">HTML</button><select data-imageformat="${d.id}" aria-label="图片格式"><option value="png">PNG</option><option value="jpg">JPG</option><option value="webp">WEBP</option></select><button data-convertimage="${d.id}">转图片</button></div><div class="doc-buttons"><button data-rename="${d.id}">改名</button><button data-del="${d.id}">删除</button></div>${d.ocrText?'<small class="ocr-ready">已识别文字</small>':''}</div>`;area.append(el)});
area.querySelectorAll("[data-wordtext]").forEach(b=>b.onclick=()=>exportWord(b.dataset.wordtext,"text"));
area.querySelectorAll("[data-wordimage]").forEach(b=>b.onclick=()=>exportWord(b.dataset.wordimage,"image"));
area.querySelectorAll("[data-txt]").forEach(b=>b.onclick=()=>exportText(b.dataset.txt,"txt"));
area.querySelectorAll("[data-html]").forEach(b=>b.onclick=()=>exportText(b.dataset.html,"html"));
area.querySelectorAll("[data-convertimage]").forEach(b=>b.onclick=()=>{const sel=area.querySelector('[data-imageformat="'+b.dataset.convertimage+'"]');exportImage(b.dataset.convertimage,sel.value)});

area.querySelectorAll("[data-open]").forEach(b=>b.onclick=()=>{const d=visible.find(x=>x.id==b.dataset.open);downloadBlob(d.blob,d.name.replace(/\.[^.]+$/,"")+".jpg")});area.querySelectorAll("[data-del]").forEach(b=>b.onclick=()=>{if(confirm("确定删除这份本地文件？")){const r=tx("readwrite").delete(Number(b.dataset.del));r.onsuccess=renderDocs}});area.querySelectorAll("[data-rename]").forEach(b=>b.onclick=()=>{const d=visible.find(x=>x.id==b.dataset.rename),name=prompt("输入新的文件名称",d.name);if(name?.trim()){d.name=name.trim();const r=tx("readwrite").put(d);r.onsuccess=renderDocs}})}}
$("#searchDocs")?.addEventListener("input",renderDocs);
async function ensureTesseract(){if(window.Tesseract)return window.Tesseract;await new Promise((resolve,reject)=>{const s=document.createElement("script");s.src="https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js";s.onload=resolve;s.onerror=()=>reject(Error("OCR组件下载失败"));document.head.append(s)});return window.Tesseract}
function makeOcrCanvases(source){
 const maxSide=4000,scale=Math.min(2.5,maxSide/Math.max(source.width,source.height));
 const w=Math.max(1,Math.round(source.width*scale)),h=Math.max(1,Math.round(source.height*scale));
 const base=document.createElement("canvas");base.width=w;base.height=h;
 const ctx=base.getContext("2d",{willReadFrequently:true});ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality="high";ctx.drawImage(source,0,0,w,h);
 const data=ctx.getImageData(0,0,w,h),pixels=data.data,hist=new Uint32Array(256),gray=new Uint8Array(w*h);
 for(let i=0,j=0;i<pixels.length;i+=4,j++){const v=Math.max(0,Math.min(255,Math.round(.299*pixels[i]+.587*pixels[i+1]+.114*pixels[i+2])));gray[j]=v;hist[v]++}
 let total=gray.length,sum=0;for(let i=0;i<256;i++)sum+=i*hist[i];
 let sumB=0,wB=0,maxVariance=-1,threshold=160;
 for(let t=0;t<256;t++){wB+=hist[t];if(!wB)continue;const wF=total-wB;if(!wF)break;sumB+=t*hist[t];const between=wB*wF*Math.pow(sumB/wB-(sum-sumB)/wF,2);if(between>maxVariance){maxVariance=between;threshold=t}}
 const enhanced=document.createElement("canvas");enhanced.width=w;enhanced.height=h;const ectx=enhanced.getContext("2d");const out=ectx.createImageData(w,h);
 for(let j=0,i=0;j<gray.length;j++,i+=4){const v=gray[j];const contrast=Math.max(0,Math.min(255,(v-128)*1.28+128));out.data[i]=out.data[i+1]=out.data[i+2]=contrast;out.data[i+3]=255}
 ectx.putImageData(out,0,0);
 const binary=document.createElement("canvas");binary.width=w;binary.height=h;const bctx=binary.getContext("2d"),bd=bctx.createImageData(w,h);
 for(let j=0,i=0;j<gray.length;j++,i+=4){const v=gray[j]>threshold?255:0;bd.data[i]=bd.data[i+1]=bd.data[i+2]=v;bd.data[i+3]=255}
 bctx.putImageData(bd,0,0);
 return [enhanced,binary];
}
async function exportOcrWord(){
 const text=$("#ocrResult").value.trim();if(!text){alert("没有可导出的识别文字。");return}
 try{const lib=await loadDocx(),children=[new lib.Paragraph({children:[new lib.TextRun({text:currentName.replace(/\.[^.]+$/,""),bold:true,size:28})]})];
 text.split(/\r?\n/).forEach(line=>children.push(new lib.Paragraph({children:[new lib.TextRun({text:line||" "})]})));
 const doc=new lib.Document({sections:[{properties:{page:{margin:{top:900,right:900,bottom:900,left:900}}},children}]});
 downloadBlob(await lib.Packer.toBlob(doc),(currentName.replace(/\.[^.]+$/,"")||"OCR识别结果")+"-识别文字.docx");
 }catch(err){alert("Word导出失败："+(err.message||"请检查网络后重试"))}
}
$("#downloadOcrTxt")?.addEventListener("click",()=>{const text=$("#ocrResult").value;if(!text.trim()){alert("没有可导出的识别文字。");return}downloadBlob(new Blob(["\\ufeff"+text],{type:"text/plain;charset=utf-8"}),(currentName.replace(/\.[^.]+$/,"")||"OCR识别结果")+".txt")});
$("#downloadOcrWord")?.addEventListener("click",exportOcrWord);
$("#runOcr")?.addEventListener("click",async()=>{
 if(!currentImage)return;const b=$("#runOcr"),lang=$("#ocrLang")?.value||"chi_sim+eng",isRussian=lang.includes("rus");
 b.disabled=true;b.textContent="准备高精度识别…";
 let worker=null;
 try{
  const T=await ensureTesseract(),ocrSource=buildFullCanvas(),canvases=makeOcrCanvases(ocrSource);
  worker=await T.createWorker(lang,T.OEM.LSTM_ONLY,{logger:m=>{if(m.status==="recognizing text")b.textContent="识别中 "+Math.round(m.progress*100)+"%";else if(m.status==="loading language traineddata")b.textContent="加载语言模型 "+Math.round((m.progress||0)*100)+"%"} ,langPath:isRussian?"https://tessdata.projectnaptha.com/4.0.0_best":"https://tessdata.projectnaptha.com/4.0.0",gzip:true});
  await worker.setParameters({preserve_interword_spaces:"1",tessedit_pageseg_mode:T.PSM.AUTO});
  let best=null;
  for(let i=0;i<canvases.length;i++){b.textContent="正在优化识别 "+(i+1)+"/"+canvases.length;const result=await worker.recognize(canvases[i]);if(!best||((result.data.confidence||0)>(best.data.confidence||0)))best=result}
  ocrText=best?.data.text||"";$("#ocrResult").value=ocrText;$("#ocrResultWrap").classList.remove("hidden");
  const confidence=Math.round(best?.data.confidence||0);$("#ocrConfidence").textContent="识别置信度："+confidence+"%"+(confidence<75?"（建议检查文字并手动修正）":"");
  b.textContent="识别完成";
 }catch(err){console.error(err);alert("OCR加载或识别失败："+(err.message||"请检查网络后重试。"));b.textContent="识别文字"}
 finally{if(worker)try{await worker.terminate()}catch(_){}b.disabled=false}
});
$("#saveOcr")?.addEventListener("click",()=>{ocrText=$("#ocrResult").value;alert("文字已暂存，点击“保存到本机”即可连同扫描图片保存。")});
$("#backup")?.addEventListener("click",()=>{tx().getAll().onsuccess=e=>{const docs=e.target.result;Promise.all(docs.map(d=>new Promise(resolve=>{const fr=new FileReader();fr.onload=()=>resolve({...d,blobData:fr.result,blob:undefined});fr.onerror=()=>resolve(null);fr.readAsDataURL(d.blob)}))).then(rows=>{const payload={format:"zhisao-backup-v1",created:new Date().toISOString(),documents:rows.filter(Boolean)};downloadBlob(new Blob([JSON.stringify(payload)],{type:"application/json"}),"zhisao-ai-backup.json")})}});
$("#restore")?.addEventListener("change",e=>{const f=e.target.files[0];if(!f)return;const fr=new FileReader();fr.onload=()=>{try{const data=JSON.parse(fr.result);if(data.format!=="zhisao-backup-v1"||!Array.isArray(data.documents))throw Error();let n=0;const store=tx("readwrite");data.documents.forEach(d=>{const raw=atob(d.blobData.split(",")[1]),arr=new Uint8Array(raw.length);for(let i=0;i<raw.length;i++)arr[i]=raw.charCodeAt(i);const blob=new Blob([arr],{type:d.blobData.match(/^data:([^;]+)/)?.[1]||"image/jpeg"});store.add({name:d.name,blob,created:d.created||Date.now(),category:d.category||"恢复文件",ocrText:d.ocrText||""});n++});store.transaction.oncomplete=()=>{renderDocs();alert("恢复完成："+n+" 份文件。")}}catch(err){alert("备份文件格式不正确或已损坏。")}};fr.readAsText(f);e.target.value=""});
$("#makePdf").onclick=()=>{tx().getAll().onsuccess=e=>{const docs=e.target.result;if(!docs.length)return;const win=window.open("","_blank");if(!win){alert("请允许弹出窗口后重试。");return}const urls=docs.map(d=>URL.createObjectURL(d.blob));win.document.write('<html><head><title>智扫 AI PDF</title><style>@page{margin:12mm}body{margin:0}section{page-break-after:always;height:270mm;display:flex;align-items:center;justify-content:center}img{max-width:100%;max-height:100%;object-fit:contain}</style></head><body>'+urls.map(u=>`<section><img src="${u}"></section>`).join("")+'<script>window.onload=()=>setTimeout(()=>window.print(),500)<\\/script></body></html>');win.document.close()}};
if("serviceWorker"in navigator)window.addEventListener("load",()=>navigator.serviceWorker.register("./sw.js").catch(()=>{}));

/* PDF workspace: PDF.js renders locally; pdf-lib edits locally. */
let pdfJsPromise=null,pdfLibPromise=null,pdfWorkspaceId=null,pdfWorkspacePages=[];
async function loadPdfJs(){
 if(window.pdfjsLib)return window.pdfjsLib;
 if(!pdfJsPromise)pdfJsPromise=new Promise((resolve,reject)=>{
  const s=document.createElement("script");s.src="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js";
  s.onload=()=>{if(!window.pdfjsLib){reject(Error("PDF预览组件未启动"));return}window.pdfjsLib.GlobalWorkerOptions.workerSrc="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";resolve(window.pdfjsLib)};
  s.onerror=()=>reject(Error("PDF预览组件下载失败"));document.head.append(s);
 });
 return pdfJsPromise;
}
async function loadPdfLib(){
 if(window.PDFLib)return window.PDFLib;
 if(!pdfLibPromise)pdfLibPromise=new Promise((resolve,reject)=>{
  const s=document.createElement("script");s.src="https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js";
  s.onload=()=>window.PDFLib?resolve(window.PDFLib):reject(Error("PDF编辑组件未启动"));
  s.onerror=()=>reject(Error("PDF编辑组件下载失败"));document.head.append(s);
 });
 return pdfLibPromise;
}
function pdfBase(name){return (name||"PDF文档").replace(/\.pdf$/i,"")||"PDF文档"}
function getPdf(id){return new Promise((resolve,reject)=>{const r=ptx().get(Number(id));r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})}
function allPdfs(){return new Promise((resolve,reject)=>{const r=ptx().getAll();r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})}
async function importPdfs(files){
 const status=$("#pdfStatus");status.textContent="正在导入…";
 for(const file of files){
  if(file.type!=="application/pdf"&&!/\.pdf$/i.test(file.name))continue;
  try{
   const bytes=await file.arrayBuffer(),lib=await loadPdfLib(),pdf=await lib.PDFDocument.load(bytes,{ignoreEncryption:false});
   const pages=pdf.getPageCount();
   await new Promise((resolve,reject)=>{const r=ptx("readwrite").add({name:file.name,blob:file,created:Date.now(),pageCount:pages,pageOrder:Array.from({length:pages},(_,i)=>i)});r.onsuccess=resolve;r.onerror=()=>reject(r.error)});
  }catch(err){alert("导入 "+file.name+" 失败："+(err.message||"文件可能已加密或损坏。"))}
 }
 await renderPdfDocs();status.textContent="导入完成";
}
async function renderPdfDocs(){
 if(!db)return;
 const docs=await allPdfs(),area=$("#pdfDocuments");
 if(!docs.length){area.innerHTML='<div class="empty"><div>▤</div><b>还没有 PDF 文件</b><p>导入 PDF 后即可管理页面。</p></div>';$("#mergePdfs").disabled=true;return}
 $("#mergePdfs").disabled=docs.length<2;area.innerHTML="";
 for(const d of docs){
  const card=document.createElement("div");card.className="pdf-doc-card";
  card.innerHTML='<div class="pdf-doc-head"><div><b>'+escapeHtml(d.name)+'</b><small>'+d.pageCount+' 页 · '+new Date(d.created).toLocaleString()+'</small></div><div class="pdf-doc-buttons"><button data-pdf-open="'+d.id+'">管理页面</button><button data-pdf-split="'+d.id+'">拆分成单页</button><button data-pdf-download="'+d.id+'">下载原件</button><button data-pdf-delete="'+d.id+'">删除</button></div></div><div class="pdf-page-grid" id="pdfpages-'+d.id+'"></div>';
  area.append(card);
  card.querySelector('[data-pdf-open]').onclick=()=>openPdfWorkspace(d.id);
  card.querySelector('[data-pdf-split]').onclick=()=>splitPdf(d.id);
  card.querySelector('[data-pdf-download]').onclick=()=>downloadBlob(d.blob,d.name);
  card.querySelector('[data-pdf-delete]').onclick=async()=>{if(confirm("确定从本机文档库删除这份 PDF？")){await new Promise(resolve=>{const r=ptx("readwrite").delete(d.id);r.onsuccess=resolve;r.onerror=resolve});if(pdfWorkspaceId===d.id){pdfWorkspaceId=null;pdfWorkspacePages=[]}renderPdfDocs()}};
 }
}
async function openPdfWorkspace(id){
 try{
  const d=await getPdf(id);if(!d)return;
  const pdfjs=await loadPdfJs(),data=await d.blob.arrayBuffer(),pdf=await pdfjs.getDocument({data}).promise;
  pdfWorkspaceId=id;pdfWorkspacePages=[...(d.pageOrder||Array.from({length:pdf.numPages},(_,i)=>i))];
  const area=$("#pdfpages-"+id);area.innerHTML="";
  for(let pos=0;pos<pdfWorkspacePages.length;pos++){
   const pageNo=pdfWorkspacePages[pos],page=await pdf.getPage(pageNo+1),viewport=page.getViewport({scale:0.42}),canvas=document.createElement("canvas"),ctx=canvas.getContext("2d");
   canvas.width=Math.round(viewport.width);canvas.height=Math.round(viewport.height);
   await page.render({canvasContext:ctx,viewport}).promise;
   const tile=document.createElement("div");tile.className="pdf-page-tile";
   const img=document.createElement("img");img.src=canvas.toDataURL("image/jpeg",0.78);
   const label=document.createElement("small");label.textContent="当前顺序第 "+(pos+1)+" 页（原第 "+(pageNo+1)+" 页）";
   const controls=document.createElement("div");controls.className="pdf-page-controls";
   const up=document.createElement("button");up.textContent="↑ 上移";up.disabled=pos===0;
   const down=document.createElement("button");down.textContent="↓ 下移";down.disabled=pos===pdfWorkspacePages.length-1;
   const remove=document.createElement("button");remove.textContent="删除页";remove.disabled=pdfWorkspacePages.length===1;remove.onclick=()=>removePdfPage(pos);
   up.onclick=()=>movePdfPage(pos,-1);down.onclick=()=>movePdfPage(pos,1);
   controls.append(up,down,remove);tile.append(img,label,controls);area.append(tile);
  }
  const status=$("#pdfStatus");status.textContent="正在管理："+d.name+"（调整顺序后点击“保存页面顺序并导出”）";
  let actions=$("#pdf-workspace-actions");if(!actions){actions=document.createElement("div");actions.id="pdf-workspace-actions";actions.className="pdf-actions";$("#pdfDocuments").prepend(actions)}
  actions.innerHTML='<button id="savePdfOrder" class="tool">保存页面顺序并导出</button><button id="cancelPdfOrder" class="tool">取消调整</button>';
  $("#savePdfOrder").onclick=()=>exportReorderedPdf();$("#cancelPdfOrder").onclick=()=>{pdfWorkspaceId=null;pdfWorkspacePages=[];actions.remove();renderPdfDocs()};
 }catch(err){alert("无法打开PDF："+(err.message||"文件可能已加密或损坏。"))}
}
function removePdfPage(index){if(pdfWorkspacePages.length<=1)return;if(!confirm("从导出副本中删除这一页？原始PDF不会被修改。"))return;pdfWorkspacePages.splice(index,1);openPdfWorkspace(pdfWorkspaceId)}
function movePdfPage(index,delta){
 const next=index+delta;if(next<0||next>=pdfWorkspacePages.length)return;
 [pdfWorkspacePages[index],pdfWorkspacePages[next]]=[pdfWorkspacePages[next],pdfWorkspacePages[index]];
 openPdfWorkspace(pdfWorkspaceId);
}
async function exportReorderedPdf(){
 try{
  const d=await getPdf(pdfWorkspaceId),lib=await loadPdfLib(),src=await lib.PDFDocument.load(await d.blob.arrayBuffer()),out=await lib.PDFDocument.create();
  const pages=await out.copyPages(src,pdfWorkspacePages);pages.forEach(p=>out.addPage(p));
  const bytes=await out.save();downloadBlob(new Blob([bytes],{type:"application/pdf"}),pdfBase(d.name)+"-调整顺序.pdf");
  d.pageOrder=[...pdfWorkspacePages];await new Promise((resolve,reject)=>{const r=ptx("readwrite").put(d);r.onsuccess=resolve;r.onerror=()=>reject(r.error)});$("#pdfStatus").textContent="页面顺序已保存，并已导出新PDF（原文件保留）";
 }catch(err){alert("导出失败："+(err.message||"请重试"))}
}
async function splitPdf(id){
 try{
  const d=await getPdf(id),lib=await loadPdfLib(),src=await lib.PDFDocument.load(await d.blob.arrayBuffer());
  for(let i=0;i<src.getPageCount();i++){const out=await lib.PDFDocument.create(),[page]=await out.copyPages(src,[i]);out.addPage(page);const bytes=await out.save();downloadBlob(new Blob([bytes],{type:"application/pdf"}),pdfBase(d.name)+"-第"+(i+1)+"页.pdf");await new Promise(r=>setTimeout(r,120))}
  $("#pdfStatus").textContent="已拆分 "+src.getPageCount()+" 页；浏览器可能会询问是否允许多个下载。";
 }catch(err){alert("拆分失败："+(err.message||"请重试"))}
}
$("#pdfPicker")?.addEventListener("change",e=>{const files=[...e.target.files];if(files.length)importPdfs(files);e.target.value=""});
$("#mergePdfs")?.addEventListener("click",async()=>{
 try{
  const docs=await allPdfs();if(docs.length<2)return;
  const lib=await loadPdfLib(),out=await lib.PDFDocument.create();
  for(const d of docs){const src=await lib.PDFDocument.load(await d.blob.arrayBuffer()),pages=await out.copyPages(src,src.getPageIndices());pages.forEach(p=>out.addPage(p))}
  const bytes=await out.save();downloadBlob(new Blob([bytes],{type:"application/pdf"}),"智扫AI-合并文档.pdf");
  $("#pdfStatus").textContent="已合并 "+docs.length+" 份 PDF（按导入顺序）";
 }catch(err){alert("合并失败："+(err.message||"文件可能已加密或损坏。"))}
});
const originalDbReady=request.onsuccess;


/* Local document tools: QR/barcode, signatures, watermark copies, Office exports and PDF/DOCX conversion. */
function refreshToolSelects(){
 if(!db)return;tx().getAll().onsuccess=e=>{
  const docs=e.target.result,opts='<option value="">选择本机文档</option>'+docs.map(d=>'<option value="'+d.id+'">'+escapeHtml(d.name)+'</option>').join('');
  ["qrDoc","watermarkDoc","bookDoc","idFrontDoc","idBackDoc","idOcrFront","idOcrBack"].forEach(id=>{const el=$("#"+id);if(el){const old=el.value;el.innerHTML=opts;if(old)el.value=old}});
  const pdfsSelect=$("#pdfWordDoc");if(pdfsSelect){const old=pdfsSelect.value;ptx().getAll().onsuccess=ev=>{pdfsSelect.innerHTML='<option value="">选择已导入 PDF</option>'+ev.target.result.map(d=>'<option value="'+d.id+'">'+escapeHtml(d.name)+'</option>').join('');if(old)pdfsSelect.value=old}}
 }
}
const _renderDocs=renderDocs;
renderDocs=function(){_renderDocs();refreshToolSelects()};
$("#openScanner")?.addEventListener("click",()=>{window.scrollTo({top:$("#actions")?.offsetTop||0,behavior:"smooth"});$("#camera")?.click()});
$("#openEnhance")?.addEventListener("click",()=>{document.querySelector("#editor")?.scrollIntoView({behavior:"smooth",block:"center"})});
$("#readQr")?.addEventListener("click",async()=>{
 const id=$("#qrDoc").value;if(!id){$("#qrResult").textContent="请先选择文档";return}
 try{
  if(!("BarcodeDetector"in window))throw Error("当前浏览器暂不支持本地条码识别，请使用最新版 Chrome 或 Edge。");
  const d=await getDoc(id),bitmap=await createImageBitmap(d.blob),detector=new BarcodeDetector({formats:["qr_code","code_128","code_39","ean_13","ean_8","upc_a","upc_e","itf","data_matrix","pdf417","aztec"]}),codes=await detector.detect(bitmap);bitmap.close?.();
  $("#qrResult").textContent=codes.length?codes.map(x=>x.format+": "+x.rawValue).join("\n"):"没有检测到二维码或条形码";
 }catch(err){$("#qrResult").textContent=err.message||"识别失败"}
});
const sig=$("#signaturePad"),sigCtx=sig?.getContext("2d");let sigDrawing=false,sigHasInk=false;
if(sigCtx){sigCtx.lineWidth=5;sigCtx.lineCap="round";sigCtx.lineJoin="round";sigCtx.strokeStyle="#14243a";
 const pos=e=>{const r=sig.getBoundingClientRect();return {x:(e.clientX-r.left)*sig.width/r.width,y:(e.clientY-r.top)*sig.height/r.height}};
 sig.addEventListener("pointerdown",e=>{sigDrawing=true;sigHasInk=true;sig.setPointerCapture(e.pointerId);const p=pos(e);sigCtx.beginPath();sigCtx.moveTo(p.x,p.y)});
 sig.addEventListener("pointermove",e=>{if(!sigDrawing)return;const p=pos(e);sigCtx.lineTo(p.x,p.y);sigCtx.stroke()});
 ["pointerup","pointercancel","lostpointercapture"].forEach(ev=>sig.addEventListener(ev,()=>sigDrawing=false));
}
$("#clearSignature")?.addEventListener("click",()=>{sigCtx?.clearRect(0,0,sig.width,sig.height);sigHasInk=false});
$("#saveSignature")?.addEventListener("click",()=>{if(!sigHasInk){alert("请先手写签名。");return}sig.toBlob(blob=>downloadBlob(blob,"智扫AI-电子签名.png"),"image/png")});
$("#applyWatermark")?.addEventListener("click",async()=>{
 const id=$("#watermarkDoc").value,label=$("#watermarkText").value.trim();if(!id||!label){alert("请选择文档并输入水印文字。");return}
 try{const d=await getDoc(id),bitmap=await createImageBitmap(d.blob),c=document.createElement("canvas");c.width=bitmap.width;c.height=bitmap.height;const ctx=c.getContext("2d");ctx.drawImage(bitmap,0,0);bitmap.close?.();
  const size=Math.max(22,Math.round(c.width/24));ctx.save();ctx.globalAlpha=.22;ctx.fillStyle="#8b1e1e";ctx.font="bold "+size+"px sans-serif";ctx.translate(c.width/2,c.height/2);ctx.rotate(-Math.PI/7);ctx.textAlign="center";ctx.fillText(label,0,0,c.width*.85);ctx.restore();
  c.toBlob(blob=>{const r=tx("readwrite").add({name:fileBase(d.name)+"-水印.jpg",blob,created:Date.now(),category:d.category||"未分类",ocrText:d.ocrText||"",width:c.width,height:c.height});r.onsuccess=()=>{renderDocs();alert("已生成带水印副本，原件未修改。")}},"image/jpeg",.96);
 }catch(err){alert("水印添加失败："+(err.message||"请重试"))}
});
async function loadScriptOnce(src,globalName){
 if(window[globalName])return window[globalName];
 const existing=document.querySelector('script[data-lib="'+globalName+'"]');
 if(existing){await new Promise((res,rej)=>{existing.addEventListener("load",res,{once:true});existing.addEventListener("error",rej,{once:true})});return window[globalName]}
 await new Promise((resolve,reject)=>{const s=document.createElement("script");s.src=src;s.dataset.lib=globalName;s.onload=resolve;s.onerror=()=>reject(Error("组件下载失败："+globalName));document.head.append(s)});
 if(!window[globalName])throw Error("组件初始化失败："+globalName);return window[globalName];
}
$("#exportOcrExcel")?.addEventListener("click",async()=>{
 const textValue=$("#ocrResult")?.value||ocrText;if(!textValue.trim()){alert("请先在扫描工作区运行 OCR。");return}
 try{const XLSX=await loadScriptOnce("https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js","XLSX"),rows=textValue.split(/\r?\n/).filter(x=>x.trim()).map(x=>x.includes("\t")?x.split("\t"):[x]);const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(rows),"识别结果");XLSX.writeFile(wb,(fileBase(currentName)||"OCR结果")+".xlsx")}
 catch(err){alert("Excel生成失败："+err.message)}
});
$("#exportOcrPpt")?.addEventListener("click",async()=>{
 const textValue=$("#ocrResult")?.value||ocrText;if(!textValue.trim()){alert("请先在扫描工作区运行 OCR。");return}
 try{const pptxgen=await loadScriptOnce("https://cdn.jsdelivr.net/npm/pptxgenjs@3.12.0/dist/pptxgen.bundle.js","pptxgen"),pptx=new pptxgen();pptx.layout="LAYOUT_WIDE";const lines=textValue.split(/\r?\n/).filter(x=>x.trim()),chunks=[];for(let i=0;i<lines.length;i+=8)chunks.push(lines.slice(i,i+8));chunks.forEach((chunk,i)=>{const slide=pptx.addSlide();slide.addText(fileBase(currentName)+" · "+(i+1),{x:.5,y:.3,w:12,h:.5,fontSize:22,bold:true});slide.addText(chunk.join("\n"),{x:.7,y:1.1,w:11.8,h:5.6,fontSize:17,breakLine:false,fit:"shrink"})});await pptx.writeFile({fileName:(fileBase(currentName)||"OCR结果")+".pptx"})}
 catch(err){alert("PPT生成失败："+err.message)}
});
$("#convertPdfWord")?.addEventListener("click",async()=>{
 const id=$("#pdfWordDoc").value;if(!id){alert("请先选择 PDF。");return}
 const button=$("#convertPdfWord");button.disabled=true;button.textContent="正在提取 PDF…";let worker=null;
 try{const d=await getPdf(id),pdfjs=await loadPdfJs(),pdf=await pdfjs.getDocument({data:await d.blob.arrayBuffer()}).promise,lib=await loadDocx(),children=[],pageTexts=[];
  for(let n=1;n<=pdf.numPages;n++){const page=await pdf.getPage(n),content=await page.getTextContent(),line=content.items.map(x=>x.str).join(" ").trim();pageTexts.push(line)}
  if(pageTexts.some(x=>x.length>0)){pageTexts.forEach((line,i)=>{if(line)children.push(new lib.Paragraph({children:[new lib.TextRun({text:line})]}));if(i<pageTexts.length-1)children.push(new lib.Paragraph({children:[new lib.TextRun({text:" "})],pageBreakBefore:true}))})}
  else{
   button.textContent="扫描版逐页 OCR…";const T=await ensureTesseract(),lang=$("#ocrLang")?.value||"chi_sim+eng",isRussian=lang.includes("rus");
   worker=await T.createWorker(lang,T.OEM.LSTM_ONLY,{logger:m=>{button.textContent=m.status==="recognizing text"?"逐页识别 "+Math.round(m.progress*100)+"%":m.status==="loading language traineddata"?"加载语言模型…":"扫描版 OCR 中…"},langPath:isRussian?"https://tessdata.projectnaptha.com/4.0.0_best":"https://tessdata.projectnaptha.com/4.0.0",gzip:true});
   for(let n=1;n<=pdf.numPages;n++){button.textContent="扫描版 OCR "+n+"/"+pdf.numPages;const page=await pdf.getPage(n),viewport=page.getViewport({scale:Math.min(2.2,4000/Math.max(page.view[2],page.view[3]))}),canvas=document.createElement("canvas");canvas.width=Math.round(viewport.width);canvas.height=Math.round(viewport.height);await page.render({canvasContext:canvas.getContext("2d"),viewport}).promise;const result=await worker.recognize(canvas);children.push(new lib.Paragraph({children:[new lib.TextRun({text:"第 "+n+" 页"})]}));(result.data.text||"").split(/\r?\n/).forEach(line=>children.push(new lib.Paragraph({children:[new lib.TextRun({text:line||" "})]})));canvas.width=canvas.height=1}
  }
  if(!children.length)throw Error("没有识别到可转换的文字。");
  const doc=new lib.Document({sections:[{children}]});downloadBlob(await lib.Packer.toBlob(doc),pdfBase(d.name)+"-可编辑文字.docx");
 }catch(err){alert("PDF转Word失败："+err.message)}
 finally{if(worker)try{await worker.terminate()}catch(_){}button.disabled=false;button.textContent="提取文字并转 Word"}
});
$("#wordToPdfFile")?.addEventListener("change",async e=>{
 const file=e.target.files?.[0];if(!file)return;const win=window.open("","_blank");
 if(!win){alert("请允许弹出窗口后重新选择 DOCX。");e.target.value="";return}
 try{const mammoth=await loadScriptOnce("https://cdn.jsdelivr.net/npm/mammoth@1.8.0/mammoth.browser.min.js","mammoth"),result=await mammoth.convertToHtml({arrayBuffer:await file.arrayBuffer()}),safe=result.value||"<p>（文档为空）</p>";
  win.document.open();win.document.write("<!doctype html><html lang='zh-CN'><meta charset='utf-8'><title>"+escapeHtml(fileBase(file.name))+"</title><style>body{font-family:'Microsoft YaHei',Arial,sans-serif;line-height:1.75;margin:18mm;color:#222}img{max-width:100%}table{border-collapse:collapse;width:100%}td,th{border:1px solid #aaa;padding:6px}@media print{body{margin:15mm}}</style><body>"+safe+"<script>window.onload=()=>setTimeout(()=>window.print(),400)<\\/script></body></html>");win.document.close();
 }catch(err){win.close();alert("Word转PDF失败："+(err.message||"请重试"))}e.target.value="";
});

/* ID card print sheet: A4 PDF with the standard physical card dimensions. */
$("#makeIdPdf")?.addEventListener("click",async()=>{
 const frontId=$("#idFrontDoc").value,backId=$("#idBackDoc").value,status=$("#idPdfStatus"),button=$("#makeIdPdf");
 if(!frontId||!backId){status.textContent="请选择身份证正面和反面两张图片。";return}
 if(frontId===backId){status.textContent="正面和反面不能选择同一张图片。";return}
 button.disabled=true;status.textContent="正在生成 A4 打印文件…";
 try{
  const [front,back]=await Promise.all([getDoc(frontId),getDoc(backId)]),lib=await loadPdfLib();
  const pdf=await lib.PDFDocument.create(),page=pdf.addPage([595.28,841.89]);
  const cardW=85.6*72/25.4,cardH=54*72/25.4,x=(595.28-cardW)/2;
  async function placeCard(doc,y,label){
   const bytes=await doc.blob.arrayBuffer(),img=doc.blob.type==="image/png"?await pdf.embedPng(bytes):await pdf.embedJpg(bytes);
   const scale=Math.min(cardW/img.width,cardH/img.height),w=img.width*scale,h=img.height*scale;
   page.drawText(label,{x,y:y+cardH+12,size:10});
   page.drawRectangle({x,y,width:cardW,height:cardH,borderWidth:.6,borderColor:lib.rgb(.65,.65,.65)});
   page.drawImage(img,{x:x+(cardW-w)/2,y:y+(cardH-h)/2,width:w,height:h});
  }
  await placeCard(front,555,"身份证正面 · 实际尺寸 85.6 × 54 mm");
  await placeCard(back,310,"身份证反面 · 实际尺寸 85.6 × 54 mm");
  page.drawText("打印时请选择“实际大小 / 100%”，不要选择适合页面。",{x:48,y:245,size:10,color:lib.rgb(.25,.25,.25)});
  const bytes=await pdf.save();downloadBlob(new Blob([bytes],{type:"application/pdf"}),"身份证正反面-A4打印.pdf");
  status.textContent="已生成 A4 PDF。打印请选择 100% / 实际大小；若图片未先裁边，卡片内会留白。";
 }catch(err){status.textContent="生成失败："+(err.message||"请检查所选图片格式")}
 finally{button.disabled=false}
});
/* Book spread splitter: create two full-resolution local page images without changing the source. */
$("#splitBook")?.addEventListener("click",async()=>{
 const id=$("#bookDoc").value,status=$("#bookSplitStatus"),button=$("#splitBook");
 if(!id){status.textContent="请先选择已保存的书籍照片。";return}
 button.disabled=true;status.textContent="正在拆分高清页面…";
 try{
  const d=await getDoc(id),bitmap=await createImageBitmap(d.blob),vertical=$("#bookSplitDirection").value==="vertical";
  const mid=Math.floor((vertical?bitmap.width:bitmap.height)/2);
  if(mid<100)throw Error("图片尺寸太小，无法可靠拆分。");
  const crops=vertical?[{x:0,y:0,w:mid,h:bitmap.height,label:"左页"},{x:mid,y:0,w:bitmap.width-mid,h:bitmap.height,label:"右页"}]:[{x:0,y:0,w:bitmap.width,h:mid,label:"上页"},{x:0,y:mid,w:bitmap.width,h:bitmap.height-mid,label:"下页"}];
  for(const part of crops){
   const canvas=document.createElement("canvas");canvas.width=part.w;canvas.height=part.h;
   canvas.getContext("2d").drawImage(bitmap,part.x,part.y,part.w,part.h,0,0,part.w,part.h);
   const blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/jpeg",.96));
   if(!blob)throw Error("页面图像生成失败。");
   await new Promise((resolve,reject)=>{const r=tx("readwrite").add({name:fileBase(d.name)+"-"+part.label+".jpg",blob,created:Date.now(),category:"书籍拆分页",ocrText:"",width:part.w,height:part.h});r.onsuccess=resolve;r.onerror=()=>reject(r.error)});
   canvas.width=canvas.height=1;
  }
  bitmap.close?.();renderDocs();status.textContent="完成：已生成两张独立高清页面，原始照片保持不变。";
 }catch(err){status.textContent="拆分失败："+(err.message||"请重试")}
 finally{button.disabled=false}
});
/* Batch OCR: process saved images sequentially and persist text locally. */
let batchOcrRunning=false;
$("#batchOcr")?.addEventListener("click",async()=>{
 const button=$("#batchOcr"),status=$("#batchOcrProgress");
 if(batchOcrRunning)return;
 const docs=await new Promise((resolve,reject)=>{const r=tx().getAll();r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
 if(!docs.length){status.textContent="文档库为空，请先导入或扫描图片。";return}
 batchOcrRunning=true;button.disabled=true;let worker=null,done=0,failed=0;
 const lang=$("#ocrLang")?.value||"chi_sim+eng",isRussian=lang.includes("rus");
 try{
  status.textContent="正在加载 OCR 引擎…";const T=await ensureTesseract();
  worker=await T.createWorker(lang,T.OEM.LSTM_ONLY,{logger:m=>{if(m.status==="loading language traineddata")status.textContent="加载语言模型 "+Math.round((m.progress||0)*100)+"%"} ,langPath:isRussian?"https://tessdata.projectnaptha.com/4.0.0_best":"https://tessdata.projectnaptha.com/4.0.0",gzip:true});
  await worker.setParameters({preserve_interword_spaces:"1",tessedit_pageseg_mode:T.PSM.AUTO});
  for(let i=0;i<docs.length;i++){
   const d=docs[i];status.textContent="正在识别 "+(i+1)+"/"+docs.length+"："+d.name;
   try{
    const bitmap=await createImageBitmap(d.blob),canvas=document.createElement("canvas");canvas.width=bitmap.width;canvas.height=bitmap.height;canvas.getContext("2d").drawImage(bitmap,0,0);bitmap.close?.();
    const variants=makeOcrCanvases(canvas);let best=null;
    for(const variant of variants){const result=await worker.recognize(variant);if(!best||(result.data.confidence||0)>(best.data.confidence||0))best=result;variant.width=variant.height=1}
    d.ocrText=best?.data.text||"";d.ocrConfidence=Math.round(best?.data.confidence||0);d.ocrLanguage=lang;
    await new Promise((resolve,reject)=>{const r=tx("readwrite").put(d);r.onsuccess=resolve;r.onerror=()=>reject(r.error)});done++;
   }catch(err){failed++;}
   status.textContent="已完成 "+(i+1)+"/"+docs.length+" · 成功 "+done+" · 失败 "+failed;
  }
  renderDocs();status.textContent="批量识别完成：成功 "+done+" 份，失败 "+failed+" 份。识别文字已保存在本机，可在文档搜索框中检索。";
 }catch(err){status.textContent="批量识别未能启动："+(err.message||"请检查网络后重试。")}
 finally{if(worker)try{await worker.terminate()}catch(_){}batchOcrRunning=false;button.disabled=false;button.textContent="重新批量识别"}
});
refreshToolSelects();

/* Local ID-card OCR: extract visible fields from front/back images; never persist extracted identity data. */
function parseChineseIdCard(frontText,backText){
 const clean=s=>(s||"").replace(/[：:]/g,":").replace(/[|丨]/g,"1").replace(/\s+/g," ").trim();
 const f=clean(frontText),b=clean(backText),all=f+"\n"+b;
 const find=(re)=>{const m=all.match(re);return m?m[1].trim():"未识别"};
 const idMatch=(f.match(/[0-9]{17}[0-9Xx]/)||b.match(/[0-9]{17}[0-9Xx]/)||[])[0]||"未识别";
 const validId=idMatch!=="未识别"&&(()=>{const weights=[7,9,10,5,8,4,2,1,6,3,7,9,10,5,8,4,2],codes="10X98765432";let sum=0;for(let i=0;i<17;i++)sum+=Number(idMatch[i])*weights[i];return codes[sum%11]===idMatch[17].toUpperCase()})();
 const date=f.match(/(?:出生)?[^0-9]{0,8}(19\d{2}|20\d{2})[年./ -]?(0?[1-9]|1[0-2])[月./ -]?(0?[1-9]|[12]\d|3[01])/);
 const validity=(b.match(/(20\d{2}[.年/-]\s?\d{1,2}[.月/-]\s?\d{1,2}日?\s?[-至到]+\s?(?:20\d{2}|长期)[.年/-]?\s?\d{0,2}[.月/-]?\s?\d{0,2}日?)/)||[])[1]||"未识别";
 const issuer=find(/(?:签发机关|签发)\s*[:：]?\s*([\u4e00-\u9fa5]{2,20}(?:公安局|分局|派出所))/);
 const address=find(/(?:住址)\s*[:：]?\s*([\u4e00-\u9fa5A-Za-z0-9省市区县乡镇村路街道号室栋单元-]{8,70})/);
 const name=find(/(?:姓名)\s*[:：]?\s*([\u4e00-\u9fa5]{2,5})/);
 const sex=find(/(?:性别)\s*[:：]?\s*(男|女)/);
 const nation=find(/(?:民族)\s*[:：]?\s*([\u4e00-\u9fa5]{1,5})/);
 const dob=date?date[1]+"年"+date[2]+"月"+date[3]+"日":find(/(?:出生)\s*[:：]?\s*([0-9年月日.\/ -]{8,14})/);
 return ["姓名："+name,"性别："+sex,"民族："+nation,"出生日期："+dob,"住址："+address,"公民身份号码："+(validId?idMatch:"识别到疑似号码："+idMatch+"（校验未通过，请核对）"),"签发机关："+issuer,"有效期限："+validity].join("\n");
}
$("#runIdOcr")?.addEventListener("click",async()=>{
 const frontId=$("#idOcrFront")?.value,backId=$("#idOcrBack")?.value,button=$("#runIdOcr"),status=$("#idOcrStatus"),output=$("#idOcrResult");
 if(!frontId||!backId){status.textContent="请分别选择身份证人像面和国徽面图片。";return}
 if(frontId===backId){status.textContent="正反面不能选择同一张图片。";return}
 button.disabled=true;output.value="";let worker=null;
 try{
  status.textContent="正在读取本机图片并加载中文识别模型…";
  const [front,back]=await Promise.all([getDoc(frontId),getDoc(backId)]);if(!front||!back)throw Error("所选图片不存在，请重新选择。");
  const T=await ensureTesseract();worker=await T.createWorker("chi_sim+eng",T.OEM.LSTM_ONLY,{logger:m=>{if(m.status==="loading language traineddata")status.textContent="加载中文模型 "+Math.round((m.progress||0)*100)+"%";else if(m.status==="recognizing text")status.textContent="正在识别证件文字… "+Math.round((m.progress||0)*100)+"%"},langPath:"https://tessdata.projectnaptha.com/4.0.0",gzip:true});
  await worker.setParameters({preserve_interword_spaces:"1",tessedit_pageseg_mode:T.PSM.AUTO});
  async function recognize(doc){const bitmap=await createImageBitmap(doc.blob);const canvas=document.createElement("canvas");canvas.width=bitmap.width;canvas.height=bitmap.height;canvas.getContext("2d").drawImage(bitmap,0,0);bitmap.close?.();const variants=makeOcrCanvases(canvas);let best=null;for(const v of variants){const result=await worker.recognize(v);if(!best||(result.data.confidence||0)>(best.data.confidence||0))best=result;v.width=v.height=1}canvas.width=canvas.height=1;return best?.data.text||""}
  status.textContent="正在识别人像面…";const frontText=await recognize(front);status.textContent="正在识别国徽面…";const backText=await recognize(back);
  output.value=parseChineseIdCard(frontText,backText)+"\n\n—— 人像面 OCR 原文 ——\n"+frontText+"\n—— 国徽面 OCR 原文 ——\n"+backText;
  status.textContent="识别完成。结果仅在当前页面显示，没有写入文档库；请逐项人工核对。";
 }catch(err){status.textContent="识别失败："+(err.message||"请检查图片清晰度和网络连接。")}
 finally{if(worker)try{await worker.terminate()}catch(_){}button.disabled=false}
});
$("#copyIdOcr")?.addEventListener("click",async()=>{const value=$("#idOcrResult")?.value||"";if(!value){$("#idOcrStatus").textContent="没有可复制的识别结果。";return}try{await navigator.clipboard.writeText(value);$("#idOcrStatus").textContent="已复制识别结果。"}catch(_){$("#idOcrResult").select();$("#idOcrStatus").textContent="请使用浏览器复制快捷键复制选中文字。"}});

/* Left-side tool navigation: show one workspace at a time. */
(function setupToolSidebar(){
 const grid=document.querySelector("#tool-grid-layout .tool-grid"),nav=$("#toolSidebar");
 if(!grid||!nav||nav.dataset.ready==="1")return;
 nav.dataset.ready="1";
 const cards=[...grid.querySelectorAll(".tool-card")];
 const icons=["▣","▤","▧","▦","▥","⌕","✍","◈","▤","▦","▧","⚙","▣"];
 function activate(index){
  cards.forEach((card,i)=>{card.hidden=i!==index;card.classList.toggle("active-tool",i===index)});
  [...nav.querySelectorAll("button")].forEach((button,i)=>{button.classList.toggle("active",i===index);button.setAttribute("aria-current",i===index?"page":"false")});
  nav.dataset.active=String(index);
 }
 cards.forEach((card,i)=>{
  const title=card.querySelector("b")?.textContent?.trim()||("功能 "+(i+1));
  const button=document.createElement("button");button.type="button";button.className="tool-nav-item";button.innerHTML='<span class="tool-nav-icon">'+(icons[i%icons.length])+'</span><span>'+title.replace(/[&<>"]/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[ch]))+'</span>';
  button.addEventListener("click",()=>activate(i));nav.append(button);
 });
 if(cards.length)activate(0);
})();
