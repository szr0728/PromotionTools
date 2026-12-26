// 图片加水印：预览与导出都在 canvas 上直接绘制，参数统一存在后端配置里。
import { callApp, showToast } from './bridge.js';

// 水印参数以 1080px 图片宽度为基准设计，渲染时按实际宽度等比缩放。
const REFERENCE_WIDTH = 1080;

const settings = {
  enabled: true,
  text: '',
  fontSize: 30,
  gapX: 140,
  gapY: 140,
  opacity: 0.16,
  angle: -30,
  color: '#8b5f59',
  format: 'png',
  quality: 92,
  outputDir: '',
};

let images = [];
let activeIndex = 0;
let initialized = false;
let busy = false;
let cancelRequested = false;
let saveTimer = 0;
let previewTimer = 0;

const dom = {};

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('图片读取失败'));
    img.src = src;
  });
}

function nextFrame() {
  return new Promise((resolve) => window.requestAnimationFrame(() => resolve()));
}

/* ---------- 水印绘制 ---------- */

// 在给定画布尺寸上平铺水印，预览与导出共用同一套算法。
function drawWatermark(ctx, width, height) {
  const text = settings.text.trim();
  if (!settings.enabled || !text) {
    return;
  }

  const ratio = width / REFERENCE_WIDTH;
  const fontSize = Math.max(6, settings.fontSize * ratio);
  const gapX = Math.max(0, settings.gapX * ratio);
  const gapY = Math.max(0, settings.gapY * ratio);

  ctx.save();
  ctx.globalAlpha = settings.opacity;
  ctx.fillStyle = settings.color || '#8b5f59';
  ctx.font = `${fontSize}px "Microsoft YaHei", "PingFang SC", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.translate(width / 2, height / 2);
  ctx.rotate((settings.angle * Math.PI) / 180);

  const textWidth = Math.max(1, ctx.measureText(text).width);
  const stepX = Math.max(textWidth + gapX, textWidth * 1.05);
  const stepY = Math.max(fontSize * 1.25 + gapY, fontSize * 1.25);
  // 旋转后按对角线长度铺满整张图，四角不会漏。
  const diag = Math.hypot(width, height);

  let row = 0;
  for (let y = -diag; y <= diag; y += stepY) {
    // 隔行错开半格，平铺看起来更均匀。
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
  return { width: Math.max(120, rect.width), height: Math.max(120, rect.height) };
}

function drawPreview() {
  const image = images[activeIndex];
  const ctx = dom.canvas.getContext('2d');
  dom.stageEmpty.hidden = Boolean(image);
  dom.canvas.hidden = !image;
  if (!image) {
    ctx.clearRect(0, 0, dom.canvas.width, dom.canvas.height);
    return;
  }

  const box = stageSize();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const fit = Math.min((box.width - 36) / image.width, (box.height - 36) / image.height);
  const paintW = Math.max(40, Math.round(image.width * fit));
  const paintH = Math.max(40, Math.round(image.height * fit));

  dom.canvas.style.width = `${paintW}px`;
  dom.canvas.style.height = `${paintH}px`;
  dom.canvas.width = Math.round(paintW * dpr);
  dom.canvas.height = Math.round(paintH * dpr);

  ctx.clearRect(0, 0, dom.canvas.width, dom.canvas.height);
  ctx.drawImage(image.img, 0, 0, dom.canvas.width, dom.canvas.height);
  drawWatermark(ctx, dom.canvas.width, dom.canvas.height);
}

function schedulePreview() {
  window.clearTimeout(previewTimer);
  previewTimer = window.setTimeout(drawPreview, 90);
}

/* ---------- 图片列表 ---------- */

function renderThumbs() {
  dom.thumbs.replaceChildren();
  dom.thumbs.hidden = images.length === 0;

  images.forEach((image, index) => {
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'thumb-item';
    item.classList.toggle('is-active', index === activeIndex);
    item.title = image.name;

    const img = document.createElement('img');
    img.src = image.src;
    img.alt = image.name;

    const label = document.createElement('span');
    label.textContent = image.name;

    item.append(img, label);
    item.addEventListener('click', () => {
      activeIndex = index;
      renderThumbs();
      drawPreview();
    });
    dom.thumbs.append(item);
  });

  dom.countChip.innerHTML = `<b>${images.length}</b> 张待处理`;
  dom.exportBtn.disabled = busy || images.length === 0;
  dom.stageHint.textContent = images.length
    ? `正在预览：${images[activeIndex]?.name || ''} · 点预览区可换一批图片`
    : '点击预览区选择图片，点下面的缩略图可切换预览';
  dom.stageActions.hidden = images.length === 0;
}

async function pickImages() {
  if (busy) {
    return;
  }
  const picked = await callApp('PickWatermarkImages');
  if (!picked || picked.length === 0) {
    return;
  }

  const added = [];
  for (const item of picked) {
    try {
      const img = await loadImage(item.data);
      added.push({
        path: item.path,
        name: item.name,
        src: item.data,
        img,
        width: img.naturalWidth,
        height: img.naturalHeight,
      });
    } catch (error) {
      showToast(`「${item.name}」读取失败，已跳过`);
    }
  }

  images = added;
  activeIndex = 0;
  renderThumbs();
  drawPreview();
  if (added.length > 0) {
    showToast(`已载入 ${added.length} 张图片`);
  }
}

function clearImages() {
  if (busy) {
    return;
  }
  images = [];
  activeIndex = 0;
  renderThumbs();
  drawPreview();
  clearResults();
  dom.progress.hidden = true;
}

/* ---------- 参数同步 ---------- */

function syncControls() {
  dom.enabled.checked = settings.enabled;
  dom.text.value = settings.text;
  dom.size.value = String(Math.round(settings.fontSize));
  dom.sizeValue.textContent = String(Math.round(settings.fontSize));
  dom.gapX.value = String(Math.round(settings.gapX));
  dom.gapXValue.textContent = String(Math.round(settings.gapX));
  dom.gapY.value = String(Math.round(settings.gapY));
  dom.gapYValue.textContent = String(Math.round(settings.gapY));
  dom.opacity.value = String(Math.round(settings.opacity * 100));
  dom.opacityValue.textContent = `${Math.round(settings.opacity * 100)}%`;
  dom.angle.value = String(Math.round(settings.angle));
  dom.angleValue.textContent = `${Math.round(settings.angle)}°`;
  dom.color.value = settings.color;
  dom.colorValue.textContent = settings.color;
  // 没启用就不铺开水印的一堆参数
  dom.params.hidden = !settings.enabled;

  dom.qualityInput.value = String(settings.quality);
  dom.qualityValue.textContent = String(settings.quality);
  dom.qualityRow.hidden = settings.format !== 'jpg';
  dom.outDir.textContent = settings.outputDir || '未设置';

  dom.formatGroup.querySelectorAll('.segment').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.format === settings.format);
  });
}

function persist() {
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    callApp('SaveImageWatermarkSettings', {
      enabled: settings.enabled,
      text: settings.text,
      fontSize: settings.fontSize,
      gapX: settings.gapX,
      gapY: settings.gapY,
      opacity: settings.opacity,
      angle: settings.angle,
      color: settings.color,
      format: settings.format,
      quality: settings.quality,
      outputDir: settings.outputDir,
    });
  }, 350);
}

/* ---------- 导出 ---------- */

function renderFull(image) {
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext('2d');

  if (settings.format === 'jpg') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.drawImage(image.img, 0, 0);
  drawWatermark(ctx, canvas.width, canvas.height);

  const mime = settings.format === 'jpg' ? 'image/jpeg' : 'image/png';
  return canvas.toDataURL(mime, settings.quality / 100);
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

async function exportImages() {
  if (busy || images.length === 0) {
    return;
  }
  busy = true;
  cancelRequested = false;
  dom.exportBtn.disabled = true;
  dom.cancelBtn.hidden = false;
  clearResults();
  dom.progress.hidden = false;

  let done = 0;
  try {
    for (let index = 0; index < images.length; index += 1) {
      if (cancelRequested) {
        break;
      }
      const image = images[index];
      setProgress(index / images.length, `正在处理 ${index + 1}/${images.length}：${image.name}`);
      await nextFrame();

      const dataURL = renderFull(image);
      const base = image.name.replace(/\.[^.]+$/, '');
      const saved = await callApp('SaveRenderedImage', settings.outputDir, `${base}-水印`, dataURL);
      if (saved) {
        addResult(saved);
        done += 1;
      }
    }

    if (cancelRequested) {
      setProgress(0, `已取消，已输出 ${dom.results.children.length} 个文件`);
      showToast('已取消导出');
    } else {
      setProgress(1, `完成，已输出 ${done} 张`);
      showToast(`已导出 ${done} 张到 ${settings.outputDir}`);
    }
  } catch (error) {
    setProgress(0, '导出失败');
    showToast(`导出失败：${error?.message || error}`);
  } finally {
    busy = false;
    dom.exportBtn.disabled = images.length === 0;
    dom.cancelBtn.hidden = true;
  }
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
  dom.clearBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    clearImages();
  });

  // 预览区本身就是选图入口：空态点它选图，已有图点它换一批
  dom.stage.addEventListener('click', pickImages);

  dom.enabled.addEventListener('change', () => {
    settings.enabled = dom.enabled.checked;
    syncControls();
    drawPreview();
    persist();
  });

  dom.text.addEventListener('input', () => {
    settings.text = dom.text.value;
    schedulePreview();
    persist();
  });

  dom.size.addEventListener('input', () => {
    settings.fontSize = Number(dom.size.value);
    syncControls();
    schedulePreview();
    persist();
  });

  dom.gapX.addEventListener('input', () => {
    settings.gapX = Number(dom.gapX.value);
    syncControls();
    schedulePreview();
    persist();
  });

  dom.gapY.addEventListener('input', () => {
    settings.gapY = Number(dom.gapY.value);
    syncControls();
    schedulePreview();
    persist();
  });

  dom.opacity.addEventListener('input', () => {
    settings.opacity = Number(dom.opacity.value) / 100;
    syncControls();
    schedulePreview();
    persist();
  });

  dom.angle.addEventListener('input', () => {
    settings.angle = Number(dom.angle.value);
    syncControls();
    schedulePreview();
    persist();
  });

  dom.color.addEventListener('input', () => {
    settings.color = dom.color.value;
    syncControls();
    schedulePreview();
    persist();
  });

  dom.qualityInput.addEventListener('input', () => {
    settings.quality = Number(dom.qualityInput.value);
    syncControls();
    persist();
  });

  dom.formatGroup.querySelectorAll('.segment').forEach((btn) => {
    btn.addEventListener('click', () => {
      settings.format = btn.dataset.format;
      syncControls();
      persist();
    });
  });

  dom.outPick.addEventListener('click', pickOutputDir);
  dom.exportBtn.addEventListener('click', exportImages);
  dom.cancelBtn.addEventListener('click', () => {
    cancelRequested = true;
  });
  dom.openDirBtn.addEventListener('click', () => callApp('OpenFolder', settings.outputDir));

  window.addEventListener('resize', () => {
    if (!dom.view.hidden) {
      schedulePreview();
    }
  });
}

async function ensureSettings() {
  const remote = await callApp('GetImageWatermarkSettings');
  if (remote) {
    Object.assign(settings, remote);
  }
}

export async function initWatermarkView() {
  if (initialized) {
    drawPreview();
    return;
  }
  initialized = true;

  dom.view = document.getElementById('watermarkView');
  dom.back = document.getElementById('wtBack');
  dom.stage = document.getElementById('wtStage');
  dom.stageEmpty = document.getElementById('wtStageEmpty');
  dom.stageHint = document.getElementById('wtStageHint');
  dom.stageActions = document.getElementById('wtStageActions');
  dom.canvas = document.getElementById('wtCanvas');
  dom.thumbs = document.getElementById('wtThumbs');
  dom.countChip = document.getElementById('wtCountChip');
  dom.clearBtn = document.getElementById('wtClear');
  dom.enabled = document.getElementById('wtEnabled');
  dom.params = document.getElementById('wtParams');
  dom.text = document.getElementById('wtText');
  dom.size = document.getElementById('wtSize');
  dom.sizeValue = document.getElementById('wtSizeValue');
  dom.gapX = document.getElementById('wtGapX');
  dom.gapXValue = document.getElementById('wtGapXValue');
  dom.gapY = document.getElementById('wtGapY');
  dom.gapYValue = document.getElementById('wtGapYValue');
  dom.opacity = document.getElementById('wtOpacity');
  dom.opacityValue = document.getElementById('wtOpacityValue');
  dom.angle = document.getElementById('wtAngle');
  dom.angleValue = document.getElementById('wtAngleValue');
  dom.color = document.getElementById('wtColor');
  dom.colorValue = document.getElementById('wtColorValue');
  dom.formatGroup = document.getElementById('wtFormat');
  dom.qualityRow = document.getElementById('wtQualityRow');
  dom.qualityInput = document.getElementById('wtQuality');
  dom.qualityValue = document.getElementById('wtQualityValue');
  dom.outDir = document.getElementById('wtOutDir');
  dom.outPick = document.getElementById('wtOutPick');
  dom.exportBtn = document.getElementById('wtExport');
  dom.cancelBtn = document.getElementById('wtCancel');
  dom.progress = document.getElementById('wtProgress');
  dom.progressFill = document.getElementById('wtProgressFill');
  dom.progressText = document.getElementById('wtProgressText');
  dom.results = document.getElementById('wtResults');
  dom.resultCard = document.getElementById('wtResultCard');
  dom.resultChip = document.getElementById('wtResultChip');
  dom.openDirBtn = document.getElementById('wtOpenDir');

  bindEvents();
  await ensureSettings();
  syncControls();
  renderThumbs();
  drawPreview();
}
