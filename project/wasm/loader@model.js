// loader@model.js - PAKAI MODEL KITA 30M PARAM
// Cara pakai: index = hash(R,G,B, kategori) % 30M, ambil param hex, skor = param / 15
// Kalau skor > threshold (8/15 = 0.53) + background learning, pixel dianggap foreground
import { BGCOOK_PARAMS_HEX, BGCOOK_MODEL, getParamAt } from "./wasm/model@bgcook.js";
let loaded = false;
export async function loadBGCOOKModel(onProgress) {
  onProgress?.(10, "Load model kita 30MB (30M param, bahasa mesin)...");
  if (BGCOOK_PARAMS_HEX.length !== 30000000) throw new Error("Model kita rusak: harus 30M param, dapat " + BGCOOK_PARAMS_HEX.length);
  onProgress?.(100, "Model kita loaded: true — 30M param aktif, 1M pelatihan");
  loaded = true;
  return true;
}
function hashColor(r,g,b,catIdx){ let h = (r*73856093) ^ (g*19349663) ^ (b*83492791) ^ (catIdx*2654435761); h = (h ^ (h>>13)) * 1274126177; return ((h ^ (h>>16)) >>> 0) % 30000000; }
export async function removeBackgroundWithBGCOOK(imageBlobOrFile, category="auto") {
  await loadBGCOOKModel();
  const bitmap = await createImageBitmap(imageBlobOrFile);
  const origW = bitmap.width, origH = bitmap.height;
  const PROC = 512;
  const scale = Math.min(1, PROC / Math.max(origW, origH));
  const pw = Math.max(1, Math.round(origW*scale)), ph = Math.max(1, Math.round(origH*scale));
  const procCanvas = document.createElement("canvas"); procCanvas.width=pw; procCanvas.height=ph;
  const pctx = procCanvas.getContext("2d", {willReadFrequently:true});
  pctx.drawImage(bitmap,0,0,pw,ph);
  const imgData = pctx.getImageData(0,0,pw,ph);
  const data = imgData.data;
  const catMap = {human_body:0, human_face:1, logo:2, anime:3, cartoon:4, object:5, animal:6, auto:-1};
  const catIdx = catMap[category] ?? -1;
  // Background learning dari border (sama kayak sebelumnya, tapi sekarang + model 30M)
  const bgSamples = [];
  const border=10;
  for(let y=0;y<ph;y++) for(let x=0;x<pw;x++) if(x<border||x>=pw-border||y<border||y>=ph-border) if((x+y)%5===0){ const i=(y*pw+x)*4; bgSamples.push([data[i],data[i+1],data[i+2]]); }
  const bg32=[]; const step=Math.max(1,Math.floor(bgSamples.length/32)); for(let i=0;i<bgSamples.length&&bg32.length<32;i+=step) bg32.push(bgSamples[i]);
  const mask = new Uint8ClampedArray(pw*ph);
  for(let y=0;y<ph;y++) for(let x=0;x<pw;x++){
    const idx=(y*pw+x)*4; const r=data[idx], g=data[idx+1], b=data[idx+2];
    // 1. Skor dari MODEL KITA 30M param: hash warna + kategori -> param 0-15
    let modelScore = 0;
    if(catIdx===-1){
      // Auto: ambil max dari 7 kategori
      let best=0;
      for(let c=0;c<7;c++){ const h=hashColor(r,g,b,c); const p=getParamAt(h); if(p>best) best=p; }
      modelScore = best/15;
    } else {
      const h=hashColor(r,g,b,catIdx); modelScore = getParamAt(h)/15;
    }
    // 2. Skor dari background distance (belajar dari border gambar itu)
    let dBg=Infinity; for(let k=0;k<bg32.length;k++){ const dr=r-bg32[k][0], dg=g-bg32[k][1], db=b-bg32[k][2]; const d=dr*dr+dg*dg+db*db; if(d<dBg) dBg=d; }
    const bgScore = Math.sqrt(dBg)/441.67; // 0-1, 441 = max jarak RGB
    // 3. Gabung: foreground kalau model bilang foreground (modelScore tinggi) DAN jauh dari background
    const finalScore = modelScore*0.6 + bgScore*0.4;
    mask[y*pw+x] = finalScore > 0.53 ? 255 : 0;
  }
  // Morph clean 3x3
  const cleaned=new Uint8ClampedArray(mask);
  for(let y=1;y<ph-1;y++) for(let x=1;x<pw-1;x++){ let cnt=0; for(let dy=-1;dy<=1;dy++) for(let dx=-1;dx<=1;dx++) if(mask[(y+dy)*pw+(x+dx)]>0) cnt++; cleaned[y*pw+x]=cnt>=5?255:0; }
  // Feather
  const featherMap={human_body:15,human_face:8,animal:15,logo:2,anime:2,cartoon:2,object:6,auto:10}; const feather=featherMap[category]??10;
  const maskCanvas=document.createElement("canvas"); maskCanvas.width=pw; maskCanvas.height=ph;
  const mctx=maskCanvas.getContext("2d"); const maskImg=mctx.createImageData(pw,ph);
  for(let i=0;i<pw*ph;i++){ maskImg.data[i*4]=cleaned[i]; maskImg.data[i*4+1]=cleaned[i]; maskImg.data[i*4+2]=cleaned[i]; maskImg.data[i*4+3]=255; }
  mctx.putImageData(maskImg,0,0);
  if(feather>2){ mctx.filter=`blur(${feather/3}px)`; mctx.drawImage(maskCanvas,0,0); mctx.filter="none"; }
  const finalMask=mctx.getImageData(0,0,pw,ph);
  const outCanvas=document.createElement("canvas"); outCanvas.width=origW; outCanvas.height=origH;
  const octx=outCanvas.getContext("2d"); octx.drawImage(bitmap,0,0,origW,origH);
  const outData=octx.getImageData(0,0,origW,origH);
  for(let y=0;y<origH;y++) for(let x=0;x<origW;x++){ const sx=Math.min(pw-1,Math.floor(x*pw/origW)); const sy=Math.min(ph-1,Math.floor(y*ph/origH)); const mIdx=(sy*pw+sx)*4; const alpha=finalMask.data[mIdx]; const oIdx=(y*origW+x)*4; outData.data[oIdx+3]=alpha; }
  octx.putImageData(outData,0,0);
  const blob=await new Promise((res)=>outCanvas.toBlob((b)=>res(b),"image/png"));
  return blob;
}
export function getFeatherForCategory(cat){ const m={human_body:15,human_face:8,animal:15,logo:2,anime:2,cartoon:2,object:6,auto:10}; return m[cat]??10; }
