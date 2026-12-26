// PDF 转图片：用前端 pdf.js 在 WebView 里渲染，页面渲染完全走 canvas。
import * as pdfjs from '../vendor/pdfjs/pdf.min.mjs';
import { callApp, showToast } from './bridge.js';

pdfjs.GlobalWorkerOptions.workerSrc = 'vendor/pdfjs/pdf.worker.min.mjs';

const CMAP_URL = 'vendor/pdfjs/cmaps/';
const STANDARD_FONT_URL = 'vendor/pdfjs/standard_fonts/';
// 长图分块上限：单张长图太高会超出 canvas 上限，超过就自动拆成多张。
const MAX_CHUNK_HEIGHT = 20000;

// 输出宽度的可用区间，滑块与数字输入框共用。
const WIDTH_MIN = 480;
const WIDTH_MAX = 2400;

const settings = {
  watermark: {
    enabled: true,
    text: '南京励志阳光心汇心公益基金会',
    fontSize: 30,
    gap: 140,
    opacity: 0.16,
    color: '#8b5f59',
    angle: -30,
  },
  format: 'png',
  quality: 92,
  mode: 'long',
  width: 1080,
  outputDir: '',
};

let pdfDoc = null;
let pdfBaseName = '';
let pageNum = 1;
let initialized = false;
let exporting = false;
let cancelRequested = false;
let previewToken = 0;
let saveTimer = 0;
let previewTimer = 0;

const dom = {};

function nextFrame() {
  return new Promise((resolve) => window.requestAnimationFrame(() => resolve()));
}

/* ---------- 水印 ---------- */

// 水印参数以 1080px 宽度为基准，按实际渲染宽度等比缩放。
function drawWatermark(ctx, width, height) {
  const wm = settings.watermark;
  const text = (wm.text || '').trim();
  if (!wm.enabled || !text) {
    return;
  }

  const ratio = width / 1080;
  const fontSize = Math.max(8, wm.fontSize * ratio);
  const gap = Math.max(0, wm.gap * ratio);

  ctx.save();
  ctx.globalAlpha = wm.opacity;
  ctx.fillStyle = wm.color || '#8b5f59';
  ctx.font = `${fontSize}px "Microsoft YaHei", "PingFang SC", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.translate(width / 2, height / 2);
  ctx.rotate((wm.angle * Math.PI) / 180);

  const textWidth = ctx.measureText(text).width;
  const stepX = Math.max(textWidth + gap, textWidth * 1.05);
  const stepY = fontSize * 1.4 + gap * 0.6;
  const diag = Math.hypot(width, height);

  let row = 0;
  for (let y = -diag; y <= diag; y += stepY) {
    const offset = (row % 2) * (stepX / 2);
    for (let x = -diag - offset; x <= diag; x += stepX) {
      ctx.fillText(text, x, y);
    }
    row += 1;
  }
  ctx.restore();
}

/* ---------- 预览 ---------- */

function stageSize() {
  const rect = dom.stage.getBoundingClientRect();
  return { width: Math.max(120, rect.width), height: Math.max(160, rect.height) };
}

async function renderPreview() {
  dom.stageEmpty.hidden = Boolean(pdfDoc);
  dom.canvas.hidden = !pdfDoc;
  if (!pdfDoc) {
    const ctx = dom.canvas.getContext('2d');
    ctx.clearRect(0, 0, dom.canvas.width, dom.canvas.height);
    return;
  }

  const token = ++previewToken;
  const page = await pdfDoc.getPage(pageNum);
  if (token !== previewToken) {
    return;
  }

  const base = page.getViewport({ scale: 1 });
  const box = stageSize();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const fit = Math.min((box.width - 36) / base.width, (box.height - 36) / base.height);
  const viewport = page.getViewport({ scale: Math.max(fit, 0.1) * dpr });

  dom.canvas.width = Math.round(viewport.width);
  dom.canvas.height = Math.round(viewport.height);
  dom.canvas.style.width = `${Math.round(viewport.width / dpr)}px`;
  dom.canvas.style.height = `${Math.round(viewport.height / dpr)}px`;

  const ctx = dom.canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, dom.canvas.width, dom.canvas.height);
  await page.render({ canvasContext: ctx, viewport }).promise;
  if (token !== previewToken) {
    return;
  }
  drawWatermark(ctx, dom.canvas.width, dom.canvas.height);

  dom.pageText.textContent = `${pageNum} / ${pdfDoc.numPages}`;
  dom.pager.hidden = pdfDoc.numPages <= 1;
  dom.prevBtn.disabled = pageNum <= 1;
  dom.nextBtn.disabled = pageNum >= pdfDoc.numPages;
}

function schedulePreview() {
  window.clearTimeout(previewTimer);
  previewTimer = window.setTimeout(() => {
    renderPreview();
  }, 120);
}

/* ---------- 打开文件 ---------- */

async function pickPdf() {
  if (exporting) {
    return;
  }
  const picked = await callApp('PickPDFFile');
  if (!picked || !picked.url) {
    return;
  }

  dom.fileNote.textContent = `正在读取 ${picked.name}…`;
  try {
    if (pdfDoc) {
      await pdfDoc.destroy();
      pdfDoc = null;
    }
    const task = pdfjs.getDocument({
      url: picked.url,
      cMapUrl: CMAP_URL,
      cMapPacked: true,
      standardFontDataUrl: STANDARD_FONT_URL,
    });
    const doc = await task.promise;
    pdfDoc = doc;
    pdfBaseName = picked.name.replace(/\.pdf$/i, '');
    pageNum = 1;

    const mb = (picked.size / 1024 / 1024).toFixed(1);
    dom.fileNote.textContent = `${picked.name} · ${mb} MB`;
    dom.pageChip.innerHTML = `${picked.name} · <b>${doc.numPages}</b> 页`;
    dom.exportBtn.disabled = false;
    await renderPreview();
  } catch (error) {
    pdfDoc = null;
    dom.exportBtn.disabled = true;
    dom.pageChip.textContent = '未选择文件';
    dom.fileNote.textContent = '读取失败，请换一个 PDF 再试';
    showToast(`PDF 读取失败：${error?.message || error}`);
  }
}

async function goPage(delta) {
  if (!pdfDoc || exporting) {
    return;
  }
  const next = pageNum + delta;
  if (next < 1 || next > pdfDoc.numPages) {
    return;
  }
  pageNum = next;
  await renderPreview();
}

/* ---------- 渲染到画布 ---------- */

// 把某一页渲染到指定宽度的离屏画布，返回画布与页高。
async function renderPageToCanvas(page, targetWidth) {
  const base = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: targetWidth / base.width });
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport }).promise;
  return canvas;
}

function exportDataURL(canvas) {
  const mime = settings.format === 'jpg' ? 'image/jpeg' : 'image/png';
  return canvas.toDataURL(mime, settings.quality / 100);
}

function padPage(index, total) {
  const digits = String(total).length > 2 ? String(total).length : 2;
  return String(index).padStart(digits, '0');
}

function addResult(saved) {
  const li = document.createElement('li');
  li.className = 'result-item';

  const path = document.createElement('span');
  path.className = 'result-path';
  path.textContent = saved.path;
  path.title = saved.path;

  const meta = document.createElement('span');
  meta.className = 'result-meta';
  const size = saved.bytes ? `${(saved.bytes / 1024).toFixed(0)} KB` : '';
  meta.textContent = saved.width ? `${saved.width}×${saved.height} · ${size}` : size;

  li.append(path, meta);
  dom.results.append(li);
  dom.resultCard.hidden = false;
  dom.resultChip.textContent = `${dom.results.children.length} 个文件`;
}

function clearResults() {
  dom.results.replaceChildren();
  dom.resultCard.hidden = true;
  dom.resultChip.textContent = '0 个文件';
}

function setProgress(ratio, text) {
  dom.progress.hidden = false;
  dom.progressFill.style.width = `${Math.round(Math.min(ratio, 1) * 100)}%`;
  dom.progressText.textContent = text;
}

/* ---------- 导出：按页 ---------- */

async function exportPages(total) {
  let done = 0;
  for (let index = 1; index <= total; index += 1) {
    if (cancelRequested) {
      break;
    }
    setProgress((index - 1) / total, `正在渲染第 ${index}/${total} 页…`);
    await nextFrame();

    const page = await pdfDoc.getPage(index);
    const canvas = await renderPageToCanvas(page, settings.width);
    drawWatermark(canvas.getContext('2d'), canvas.width, canvas.height);

    const saved = await callApp(
      'SaveRenderedImage',
      settings.outputDir,
      `${pdfBaseName}-第${padPage(index, total)}页`,
      exportDataURL(canvas),
    );
    if (saved) {
      addResult(saved);
      done += 1;
    }
    // 及时释放大画布，避免连续导出时内存堆积。
    canvas.width = 0;
    canvas.height = 0;
  }
  return done;
}

/* ---------- 导出：长图（按高度自动分块） ---------- */

async function exportLongImage(total) {
  const widths = [];
  const heights = [];
  for (let index = 1; index <= total; index += 1) {
    const page = await pdfDoc.getPage(index);
    const base = page.getViewport({ scale: 1 });
    widths.push(base.width);
    heights.push(base.height);
  }

  // 先按目标宽度算出每页高度，再决定怎么拆块。
  const scaled = heights.map((height, index) => Math.round(height * (settings.width / widths[index])));
  const chunks = [];
  let current = { pages: [], height: 0 };
  scaled.forEach((height, index) => {
    if (current.pages.length > 0 && current.height + height > MAX_CHUNK_HEIGHT) {
      chunks.push(current);
      current = { pages: [], height: 0 };
    }
    current.pages.push(index + 1);
    current.height += height;
  });
  if (current.pages.length > 0) {
    chunks.push(current);
  }

  let done = 0;
  for (let chunkIndex = 0; chunkIndex < chunks.length; chunkIndex += 1) {
    const chunk = chunks[chunkIndex];
    const canvas = document.createElement('canvas');
    canvas.width = settings.width;
    canvas.height = chunk.height;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    let offsetY = 0;
    for (const pageNo of chunk.pages) {
      if (cancelRequested) {
        break;
      }
      setProgress(
        done / total,
        `长图第 ${chunkIndex + 1}/${chunks.length} 张 · 正在渲染第 ${pageNo}/${total} 页…`,
      );
      await nextFrame();

      const page = await pdfDoc.getPage(pageNo);
      const pageCanvas = await renderPageToCanvas(page, settings.width);
      ctx.drawImage(pageCanvas, 0, offsetY);
      offsetY += pageCanvas.height;
      pageCanvas.width = 0;
      pageCanvas.height = 0;
      done += 1;
    }

    if (cancelRequested) {
      canvas.width = 0;
      canvas.height = 0;
      break;
    }

    drawWatermark(ctx, canvas.width, canvas.height);
    const suffix = chunks.length > 1 ? `-${chunkIndex + 1}` : '';
    setProgress(Math.min(1, (done + 0.4) / total), `正在保存长图 ${chunkIndex + 1}/${chunks.length}…`);
    await nextFrame();

    const saved = await callApp(
      'SaveRenderedImage',
      settings.outputDir,
      `${pdfBaseName}-长图${suffix}`,
      exportDataURL(canvas),
    );
    if (saved) {
      addResult(saved);
    }
    canvas.width = 0;
    canvas.height = 0;
  }
  return done;
}

async function exportImages() {
  if (!pdfDoc || exporting) {
    return;
  }
  exporting = true;
  cancelRequested = false;
  dom.exportBtn.disabled = true;
  dom.cancelBtn.hidden = false;
  clearResults();
  dom.progress.hidden = false;

  const total = pdfDoc.numPages;
  let done = 0;
  try {
    if (settings.mode === 'pages') {
      done = await exportPages(total);
    } else {
      done = await exportLongImage(total);
    }

    if (cancelRequested) {
      setProgress(0, `已取消，已输出 ${dom.results.children.length} 个文件`);
      showToast('已取消导出');
    } else {
      setProgress(1, `完成，共 ${dom.results.children.length} 个文件 · ${done} 页`);
      showToast(`已输出 ${dom.results.children.length} 个文件到 ${settings.outputDir}`);
    }
  } catch (error) {
    setProgress(0, '导出失败');
    showToast(`导出失败：${error?.message || error}`);
  } finally {
    exporting = false;
    dom.exportBtn.disabled = !pdfDoc;
    dom.cancelBtn.hidden = true;
  }
}

/* ---------- 参数同步 ---------- */

// 宽度既可以用滑块拖，也可以直接输入像素值；两边都夹在合理区间内。
function clampWidth(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) {
    return settings.width;
  }
  return Math.min(WIDTH_MAX, Math.max(WIDTH_MIN, Math.round(number)));
}

function applyWidth(value) {
  settings.width = clampWidth(value);
  dom.widthInput.value = String(settings.width);
  dom.widthNumber.value = String(settings.width);
  persist();
}

function syncControls() {
  const wm = settings.watermark;
  dom.wmEnabled.checked = wm.enabled;
  dom.wmText.value = wm.text;
  dom.wmSize.value = String(Math.round(wm.fontSize));
  dom.wmSizeValue.textContent = `${Math.round(wm.fontSize)}`;
  dom.wmGap.value = String(Math.round(wm.gap));
  dom.wmGapValue.textContent = `${Math.round(wm.gap)}`;
  dom.wmOpacity.value = String(Math.round(wm.opacity * 100));
  dom.wmOpacityValue.textContent = `${Math.round(wm.opacity * 100)}%`;
  dom.wmAngle.value = String(Math.round(wm.angle));
  dom.wmAngleValue.textContent = `${Math.round(wm.angle)}°`;
  dom.wmColor.value = wm.color;
  dom.wmColorValue.textContent = wm.color;
  // 没启用就不铺开水印的一堆参数
  dom.wmParams.hidden = !wm.enabled;

  dom.widthInput.value = String(settings.width);
  dom.widthNumber.value = String(settings.width);
  dom.qualityInput.value = String(settings.quality);
  dom.qualityValue.textContent = String(settings.quality);
  dom.qualityRow.hidden = settings.format !== 'jpg';
  dom.outDir.textContent = settings.outputDir || '未设置';

  dom.modeGroup.querySelectorAll('.segment').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.mode === settings.mode);
  });
  dom.formatGroup.querySelectorAll('.segment').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.format === settings.format);
  });
}

function persist() {
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    callApp('SavePDFToolSettings', {
      watermark: { ...settings.watermark },
      format: settings.format,
      quality: settings.quality,
      mode: settings.mode,
      width: settings.width,
      outputDir: settings.outputDir,
    });
  }, 350);
}

async function pickOutputDir() {
  const dir = await callApp('PickOutputDir', '选择输出目录', settings.outputDir);
  if (!dir) {
    return;
  }
  settings.outputDir = dir;
  syncControls();
  persist();
}

/* ---------- 初始化 ---------- */

function bindEvents() {
  // 预览区本身就是选文件入口：空态点它选 PDF，已有文件点它换一份
  dom.stage.addEventListener('click', pickPdf);
  dom.prevBtn.addEventListener('click', () => goPage(-1));
  dom.nextBtn.addEventListener('click', () => goPage(1));
  dom.exportBtn.addEventListener('click', exportImages);
  dom.cancelBtn.addEventListener('click', () => {
    cancelRequested = true;
  });
  dom.outPick.addEventListener('click', pickOutputDir);
  dom.openDirBtn.addEventListener('click', () => callApp('OpenFolder', settings.outputDir));

  dom.wmEnabled.addEventListener('change', () => {
    settings.watermark.enabled = dom.wmEnabled.checked;
    syncControls();
    schedulePreview();
    persist();
  });

  dom.wmText.addEventListener('input', () => {
    settings.watermark.text = dom.wmText.value;
    schedulePreview();
    persist();
  });

  dom.wmSize.addEventListener('input', () => {
    settings.watermark.fontSize = Number(dom.wmSize.value);
    syncControls();
    schedulePreview();
    persist();
  });

  dom.wmGap.addEventListener('input', () => {
    settings.watermark.gap = Number(dom.wmGap.value);
    syncControls();
    schedulePreview();
    persist();
  });

  dom.wmOpacity.addEventListener('input', () => {
    settings.watermark.opacity = Number(dom.wmOpacity.value) / 100;
    syncControls();
    schedulePreview();
    persist();
  });

  dom.wmAngle.addEventListener('input', () => {
    settings.watermark.angle = Number(dom.wmAngle.value);
    syncControls();
    schedulePreview();
    persist();
  });

  dom.wmColor.addEventListener('input', () => {
    settings.watermark.color = dom.wmColor.value;
    syncControls();
    schedulePreview();
    persist();
  });

  dom.widthInput.addEventListener('input', () => {
    applyWidth(dom.widthInput.value);
  });

  // 输入过程中只要数值合法就跟着走，失焦时再把越界值夹回来
  dom.widthNumber.addEventListener('input', () => {
    const value = Number(dom.widthNumber.value);
    if (!dom.widthNumber.value || !Number.isFinite(value) || value < WIDTH_MIN || value > WIDTH_MAX) {
      return;
    }
    settings.width = Math.round(value);
    dom.widthInput.value = String(settings.width);
    persist();
  });

  dom.widthNumber.addEventListener('change', () => {
    applyWidth(dom.widthNumber.value);
  });

  dom.widthNumber.addEventListener('blur', () => {
    applyWidth(dom.widthNumber.value);
  });

  dom.qualityInput.addEventListener('input', () => {
    settings.quality = Number(dom.qualityInput.value);
    syncControls();
    persist();
  });

  dom.modeGroup.querySelectorAll('.segment').forEach((btn) => {
    btn.addEventListener('click', () => {
      settings.mode = btn.dataset.mode;
      syncControls();
      persist();
    });
  });

  dom.formatGroup.querySelectorAll('.segment').forEach((btn) => {
    btn.addEventListener('click', () => {
      settings.format = btn.dataset.format;
      syncControls();
      persist();
    });
  });

  window.addEventListener('resize', () => {
    if (!dom.view.hidden) {
      schedulePreview();
    }
  });
}

async function ensureSettings() {
  const remote = await callApp('GetPDFToolSettings');
  if (remote) {
    settings.watermark = { ...settings.watermark, ...(remote.watermark || {}) };
    settings.format = remote.format || settings.format;
    settings.quality = remote.quality || settings.quality;
    settings.mode = remote.mode || settings.mode;
    settings.width = remote.width || settings.width;
    settings.outputDir = remote.outputDir || settings.outputDir;
  }
}

export async function initPdfToolView() {
  if (initialized) {
    return;
  }
  initialized = true;

  dom.view = document.getElementById('pdfView');
  dom.back = document.getElementById('pdfBack');
  dom.stage = document.getElementById('pdfStage');
  dom.stageEmpty = document.getElementById('pdfStageEmpty');
  dom.canvas = document.getElementById('pdfCanvas');
  dom.pager = document.getElementById('pdfPager');
  dom.pageText = document.getElementById('pdfPageText');
  dom.prevBtn = document.getElementById('pdfPrev');
  dom.nextBtn = document.getElementById('pdfNext');
  dom.fileNote = document.getElementById('pdfFileNote');
  dom.pageChip = document.getElementById('pdfPageChip');
  dom.wmEnabled = document.getElementById('wmEnabled');
  dom.wmParams = document.getElementById('wmParams');
  dom.wmText = document.getElementById('wmText');
  dom.wmSize = document.getElementById('wmSize');
  dom.wmSizeValue = document.getElementById('wmSizeValue');
  dom.wmGap = document.getElementById('wmGap');
  dom.wmGapValue = document.getElementById('wmGapValue');
  dom.wmOpacity = document.getElementById('wmOpacity');
  dom.wmOpacityValue = document.getElementById('wmOpacityValue');
  dom.wmAngle = document.getElementById('wmAngle');
  dom.wmAngleValue = document.getElementById('wmAngleValue');
  dom.wmColor = document.getElementById('wmColor');
  dom.wmColorValue = document.getElementById('wmColorValue');
  dom.modeGroup = document.getElementById('pdfMode');
  dom.widthInput = document.getElementById('pdfWidth');
  dom.widthNumber = document.getElementById('pdfWidthNumber');
  dom.formatGroup = document.getElementById('pdfFormat');
  dom.qualityRow = document.getElementById('pdfQualityRow');
  dom.qualityInput = document.getElementById('pdfQuality');
  dom.qualityValue = document.getElementById('pdfQualityValue');
  dom.outDir = document.getElementById('pdfOutDir');
  dom.outPick = document.getElementById('pdfOutPick');
  dom.exportBtn = document.getElementById('pdfExport');
  dom.cancelBtn = document.getElementById('pdfCancel');
  dom.progress = document.getElementById('pdfProgress');
  dom.progressFill = document.getElementById('pdfProgressFill');
  dom.progressText = document.getElementById('pdfProgressText');
  dom.results = document.getElementById('pdfResults');
  dom.resultCard = document.getElementById('pdfResultCard');
  dom.resultChip = document.getElementById('pdfResultChip');
  dom.openDirBtn = document.getElementById('pdfOpenDir');

  bindEvents();
  await ensureSettings();
  syncControls();
}
