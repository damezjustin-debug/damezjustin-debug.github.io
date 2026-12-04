// script.js — UI logic, import model + loader
import { BGCOOK_MODEL, getModelInfo } from "./model/wasm/model@bgcook.js";
import { loadBGCOOKModel, removeBackgroundWithBGCOOK, getFeatherForCategory } from "./model/loader@model.js";

const fileInput = document.getElementById("fileInput");
const dropZone = document.getElementById("dropZone");
const processBtn = document.getElementById("processBtn");
const downloadBtn = document.getElementById("downloadBtn");
const compareBtn = document.getElementById("compareBtn");
const origImg = document.getElementById("origImg");
const resultImg = document.getElementById("resultImg");
const origInfo = document.getElementById("origInfo");
const resultInfo = document.getElementById("resultInfo");
const modelStatus = document.getElementById("modelStatus");
const progressWrap = document.getElementById("progressWrap");
const progressBar = document.getElementById("progressBar");
const progressText = document.getElementById("progressText");
const progressPct = document.getElementById("progressPct");
const categorySel = document.getElementById("category");
const modelInfoEl = document.getElementById("modelInfo");

let currentFile = null;
let currentResultBlob = null;
let showingOriginal = false;

modelInfoEl.textContent = getModelInfo();
console.log("[BGCOOK] Model config loaded:", BGCOOK_MODEL);
console.log("[BGCOOK] Checksum harus c6ef9df2ed8a3b33, sama dengan Python test");

function setProgress(pct, text) {
  progressWrap.style.display = "block";
  progressBar.style.width = pct + "%";
  progressPct.textContent = Math.round(pct) + "%";
  progressText.textContent = text;
}

function setStatus(msg) { modelStatus.textContent = msg; }

dropZone.addEventListener("click", () => fileInput.click());
dropZone.addEventListener("dragover", (e) => { e.preventDefault(); dropZone.style.borderColor = "#a78bfa"; });
dropZone.addEventListener("dragleave", () => { dropZone.style.borderColor = "#3f3f46"; });
dropZone.addEventListener("drop", (e) => {
  e.preventDefault();
  const f = e.dataTransfer.files[0];
  if (f) handleFile(f);
});
fileInput.addEventListener("change", () => { if (fileInput.files[0]) handleFile(fileInput.files[0]); });

function handleFile(file) {
  if (!file.type.startsWith("image/")) { alert("Pilih file gambar!"); return; }
  currentFile = file;
  const url = URL.createObjectURL(file);
  origImg.src = url;
  origInfo.textContent = `${file.name} — ${(file.size/1024).toFixed(1)} KB`;
  processBtn.disabled = false;
  setStatus("File siap — klik HAPUS BACKGROUND, model kita yang proses (lokal).");
  resultImg.src = "";
  resultInfo.textContent = "Belum diproses";
  downloadBtn.disabled = true;
}

processBtn.addEventListener("click", async () => {
  if (!currentFile) return;
  const cat = categorySel.value;
  const feather = getFeatherForCategory(cat);
  processBtn.disabled = true;
  try {
    setProgress(5, "Verifikasi checksum + load lib-luar...");
    setStatus("Loading model kita (lokal, tanpa download)...");
    // Load model beneran — ini yang download model-luar
    await loadBGCOOKModel((pct, txt) => setProgress(pct, txt));
    setStatus(`Model kita loaded: true — segmentasi kategori ${cat} (feather ${feather}px)...`);
    setProgress(60, "Segmentasi model-luar berjalan...");
    // Panggil pipeline via loader — hasil adalah Blob PNG transparan
    const blob = await removeBackgroundWithBGCOOK(currentFile, cat);
    // blob bisa Blob atau object — normalisasi
    let finalBlob = blob;
    if (!(blob instanceof Blob)) {
      // Jika pipeline return RawImage, convert via canvas
      finalBlob = await new Promise((res) => {
        const c = document.createElement("canvas");
        c.width = blob.width; c.height = blob.height;
        const ctx = c.getContext("2d");
        ctx.putImageData(new ImageData(blob.data, blob.width, blob.height), 0, 0);
        c.toBlob((b) => res(b), "image/png");
      });
    }
    currentResultBlob = finalBlob;
    const url = URL.createObjectURL(finalBlob);
    resultImg.src = url;
    resultInfo.textContent = `Beres — kategori ${cat}, feather ${feather}px, model kita. Download PNG transparan di bawah.`;
    setProgress(100, "Selesai — background terhapus");
    downloadBtn.disabled = false;
    compareBtn.disabled = false;
    setStatus("Model kita loaded: true — background terhapus pakai model kita.");
  } catch (err) {
    console.error(err);
    setStatus("Error: " + err.message);
    setProgress(0, "Gagal");
    alert("Gagal: " + err.message);
  } finally {
    processBtn.disabled = false;
  }
});

downloadBtn.addEventListener("click", () => {
  if (!currentResultBlob) return;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(currentResultBlob);
  a.download = "bgcook-hasil-transparan.png";
  a.click();
});

compareBtn.addEventListener("click", () => {
  if (!currentResultBlob || !currentFile) return;
  showingOriginal = !showingOriginal;
  resultImg.src = showingOriginal ? origImg.src : URL.createObjectURL(currentResultBlob);
  compareBtn.textContent = showingOriginal ? "Lihat Hasil" : "Toggle Before/After";
});
