// 图片加 logo：预览用 canvas 直接合成，参数统一存在后端配置里。
import { callApp, showToast } from './bridge.js';

const LOGO_SOURCES = {
  color: 'assets/logo-color.png',
  white: 'assets/logo-white.png',
};

const GRID_POSITIONS = [
  [0.12, 0.12], [0.5, 0.12], [0.88, 0.12],
  [0.12, 0.5], [0.5, 0.5], [0.88, 0.5],
  [0.12, 0.88], [0.5, 0.88], [0.88, 0.88],
];

// 裁剪固定比例：ratio 是像素宽高比，0 表示自由裁剪。
const CROP_ASPECTS = [
  { id: 'free', ratio: 0 },
  { id: '4:3', ratio: 4 / 3 },
  { id: '2:3', ratio: 2 / 3 },
  { id: '16:9', ratio: 16 / 9 },
  { id: '3:2', ratio: 3 / 2 },
  { id: '3:4', ratio: 3 / 4 },
  { id: '9:16', ratio: 9 / 16 },
];

const settings = {
  logo: 'color',
  customLogo: '',
  sizePercent: 24,
  x: 0.5,
  y: 0.87,
  crop: { x: 0, y: 0, w: 1, h: 1 },
  cropAspect: 'free',
  format: 'png',
  quality: 92,
  outputDir: '',
};

let images = [];
let activeIndex = 0;
let logoImages = { color: null, white: null, custom: null };
let initialized = false;
let busy = false;
let saveTimer = 0;
let drag = null;
let cropMode = false;
let cropDrag = null;
let cropSnapshot = null; // 进入裁剪前的参数，退出裁剪时还原
let stageGuard = 0; // 拖拽结束后的短时间里忽略预览区点击，避免顺手又弹出选图

const dom = {};

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('图片读取失败'));
    img.src = src;
  });
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function nextFrame() {
  return new Promise((resolve) => window.requestAnimationFrame(() => resolve()));
}

function currentLogo() {
  if (settings.logo === 'custom') {
    return logoImages.custom;
  }
  return logoImages[settings.logo] || logoImages.color;
}

/* ---------- 预览绘制 ---------- */

function stageBox() {
  const rect = dom.stage.getBoundingClientRect();
  return { width: Math.max(80, rect.width), height: Math.max(80, rect.height) };
}

function cropRect() {
  const crop = settings.crop || { x: 0, y: 0, w: 1, h: 1 };
  return {
    x: clamp(crop.x, 0, 1),
    y: clamp(crop.y, 0, 1),
    w: clamp(crop.w, 0.02, 1),
    h: clamp(crop.h, 0.02, 1),
  };
}

function isWholeImage() {
  const c = cropRect();
  return c.x < 0.002 && c.y < 0.002 && c.w > 0.998 && c.h > 0.998;
}

// 固定比例换算成归一化坐标里的宽高比（w/h）：crop 存的是相对底图的比例，
// 只有按当前底图宽高修正后，框在像素上才是用户选的那个比例。
function lockedAspect() {
  const preset = CROP_ASPECTS.find((item) => item.id === settings.cropAspect);
  const image = images[activeIndex];
  if (!preset || preset.ratio <= 0 || !image || !image.width) {
    return 0;
  }
  return preset.ratio * (image.height / image.width);
}

function minAspectWidth(rel) {
  // 宽高都不小于 2%，避免存下来的裁剪框被后端判成非法值。
  return 0.02 * Math.max(1, rel);
}

// 从锚点（拉新框时的起点 / 缩放时的不动角）按固定比例框出一块区域；
// 超出图片就整体缩小，比例保持不变。空间不够时返回 null，保持原裁剪框。
function aspectBox(anchorX, anchorY, px, py, rel) {
  const growLeft = px < anchorX;
  const growUp = py < anchorY;
  const availW = growLeft ? anchorX : 1 - anchorX;
  const availH = growUp ? anchorY : 1 - anchorY;
  const limitW = Math.min(availW, availH * rel);
  const minW = minAspectWidth(rel);
  if (limitW < minW) {
    return null;
  }
  const w = clamp(Math.max(Math.abs(px - anchorX), Math.abs(py - anchorY) * rel), minW, limitW);
  const h = w / rel;
  return {
    x: growLeft ? anchorX - w : anchorX,
    y: growUp ? anchorY - h : anchorY,
    w,
    h,
  };
}

// 选中比例时直接把裁剪框变成当前图上该比例能取到的最大居中框。
function fitAspectCrop() {
  const rel = lockedAspect();
  if (rel <= 0) {
    return;
  }
  let w = 1;
  let h = w / rel;
  if (h > 1) {
    h = 1;
    w = rel;
  }
  if (h < 0.02) {
    h = 0.02;
    w = Math.min(1, h * rel);
  }
  settings.crop = { x: (1 - w) / 2, y: (1 - h) / 2, w, h };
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

  // 裁剪模式看整图（方便拉框），平常只看裁剪后的画面。
  const view = cropMode ? { x: 0, y: 0, w: 1, h: 1 } : cropRect();
  const viewW = Math.max(1, image.width * view.w);
  const viewH = Math.max(1, image.height * view.h);
  const box = stageBox();
  const scale = Math.min((box.width - 36) / viewW, (box.height - 36) / viewH);
  const paintW = Math.max(40, viewW * scale);
  const paintH = Math.max(40, viewH * scale);

  dom.canvas.style.width = `${paintW}px`;
  dom.canvas.style.height = `${paintH}px`;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  dom.canvas.width = Math.round(paintW * dpr);
  dom.canvas.height = Math.round(paintH * dpr);

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, paintW, paintH);
  ctx.drawImage(
    image.img,
    view.x * image.width,
    view.y * image.height,
    view.w * image.width,
    view.h * image.height,
    0,
    0,
    paintW,
    paintH,
  );

  if (cropMode) {
    drawCropOverlay(ctx, paintW, paintH);
    return;
  }
  drawLogo(ctx, paintW, paintH);
}

// 裁剪态：暗化框外区域 + 虚线框 + 四个角柄。
function drawCropOverlay(ctx, width, height) {
  const crop = cropRect();
  const x = crop.x * width;
  const y = crop.y * height;
  const w = crop.w * width;
  const h = crop.h * height;

  ctx.save();
  ctx.fillStyle = 'rgba(24, 18, 17, 0.46)';
  ctx.fillRect(0, 0, width, y);
  ctx.fillRect(0, y + h, width, height - y - h);
  ctx.fillRect(0, y, x, h);
  ctx.fillRect(x + w, y, width - x - w, h);

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([7, 5]);
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  ctx.setLineDash([]);

  const size = 12;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
  ctx.strokeStyle = 'rgba(80, 60, 54, 0.8)';
  ctx.lineWidth = 1;
  [
    [x, y],
    [x + w, y],
    [x, y + h],
    [x + w, y + h],
  ].forEach(([cx, cy]) => {
    ctx.beginPath();
    ctx.rect(cx - size / 2, cy - size / 2, size, size);
    ctx.fill();
    ctx.stroke();
  });
  ctx.restore();
}

// 在给定画布尺寸上按同一套参数画 logo，预览与导出共用。
function drawLogo(ctx, width, height) {
  const logo = currentLogo();
  if (!logo || !logo.width || !logo.height) {
    return;
  }
  const logoW = width * settings.sizePercent / 100;
  const logoH = logoW * logo.height / logo.width;
  const centerX = clamp(settings.x * width, logoW / 2, width - logoW / 2);
  const centerY = clamp(settings.y * height, logoH / 2, height - logoH / 2);
  ctx.drawImage(logo, centerX - logoW / 2, centerY - logoH / 2, logoW, logoH);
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
    ? `正在预览：${images[activeIndex]?.name || ''} · 拖动 logo 可直接改位置，点预览区可换图`
    : '点击预览区选择图片，拖动预览里的 logo 可以改位置';
  syncCropUI();
}

async function pickImages() {
  const picked = await callApp('PickLogoImages');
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
  if (cropMode) {
    cropMode = false;
    cropSnapshot = null;
  }
  cropDrag = null;
  images = [];
  activeIndex = 0;
  renderThumbs();
  drawPreview();
  clearResults();
  dom.progress.hidden = true;
}

/* ---------- Logo 选择 ---------- */

function syncLogoOptions() {
  dom.logoOptions.querySelectorAll('.logo-option').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.logo === settings.logo);
  });

  if (settings.customLogo) {
    dom.customThumb.src = settings.customLogo;
    dom.customThumb.hidden = false;
    dom.customEmpty.hidden = true;
    dom.customNote.textContent = '已保存自定义 logo，再点「自定义」可换一张';
  } else {
    dom.customThumb.hidden = true;
    dom.customEmpty.hidden = false;
    dom.customNote.textContent = '点「自定义」上传自己的 logo，上传后会记住';
  }
}

function setLogo(kind) {
  // 还没上传过、或者已经选中自定义时，点这个选项就是选图 / 换图
  if (kind === 'custom' && (!logoImages.custom || settings.logo === 'custom')) {
    uploadLogo();
    return;
  }
  settings.logo = kind;
  syncLogoOptions();
  persist();
  drawPreview();
}

async function uploadLogo() {
  const picked = await callApp('PickLogoImage');
  if (!picked || !picked.data) {
    return;
  }
  try {
    const img = await loadImage(picked.data);
    logoImages.custom = img;
    settings.customLogo = picked.data;
    settings.logo = 'custom';
    syncLogoOptions();
    persist();
    drawPreview();
    showToast('自定义 logo 已载入并保存');
  } catch (error) {
    showToast('logo 读取失败');
  }
}

/* ---------- 参数同步 ---------- */

function syncCropUI() {
  const whole = isWholeImage();
  const crop = cropRect();
  dom.cropChip.textContent = whole
    ? '整图'
    : `裁到 ${Math.round(crop.w * 100)}% × ${Math.round(crop.h * 100)}%`;
  dom.cropReset.hidden = whole;
  // 裁剪是渐进式的：不进入裁剪态就不铺开比例与操作按钮
  dom.cropCard.hidden = !cropMode;
  dom.stageActions.hidden = cropMode || images.length === 0;
  dom.stage.classList.toggle('is-pickable', !cropMode);
  dom.canvas.classList.toggle('is-cropping', cropMode && Boolean(images.length));

  dom.cropAspects.querySelectorAll('.segment').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.aspect === settings.cropAspect);
  });
}

function setCropAspect(aspect) {
  if (aspect === settings.cropAspect) {
    return;
  }
  settings.cropAspect = aspect;
  fitAspectCrop();
  syncCropUI();
  drawPreview();
}

function setCropMode(next) {
  if (next && images.length === 0) {
    return;
  }
  if (next) {
    cropSnapshot = { crop: { ...cropRect() }, cropAspect: settings.cropAspect };
  }
  cropMode = next;
  cropDrag = null;
  syncCropUI();
  drawPreview();
}

// 应用：保留当前裁剪框并退出裁剪态。
function applyCrop() {
  cropMode = false;
  cropDrag = null;
  cropSnapshot = null;
  settings.crop = cropRect();
  syncCropUI();
  drawPreview();
  persist();
}

// 退出：丢弃这次的裁剪改动，回到进入前的样子。
function cancelCrop() {
  if (cropSnapshot) {
    settings.crop = { ...cropSnapshot.crop };
    settings.cropAspect = cropSnapshot.cropAspect;
  }
  cropMode = false;
  cropDrag = null;
  cropSnapshot = null;
  syncCropUI();
  drawPreview();
}

function resetCrop() {
  settings.crop = { x: 0, y: 0, w: 1, h: 1 };
  syncCropUI();
  drawPreview();
}

function syncControls() {
  dom.sizeInput.value = String(Math.round(settings.sizePercent));
  dom.sizeValue.textContent = `${Math.round(settings.sizePercent)}%`;
  dom.sizeChip.textContent = `${Math.round(settings.sizePercent)}%`;
  dom.qualityInput.value = String(settings.quality);
  dom.qualityValue.textContent = String(settings.quality);
  dom.qualityRow.hidden = settings.format !== 'jpg';
  dom.outDir.textContent = settings.outputDir || '未设置';

  dom.formatGroup.querySelectorAll('.segment').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.format === settings.format);
  });

  dom.grid.querySelectorAll('.grid-dot').forEach((btn, index) => {
    const [gx, gy] = GRID_POSITIONS[index];
    btn.classList.toggle('is-active', Math.abs(settings.x - gx) < 0.01 && Math.abs(settings.y - gy) < 0.01);
  });

  syncCropUI();
}

function persist() {
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    callApp('SaveImageLogoSettings', {
      logo: settings.logo,
      customLogo: settings.customLogo,
      sizePercent: settings.sizePercent,
      x: settings.x,
      y: settings.y,
      crop: { ...cropRect() },
      cropAspect: settings.cropAspect,
      format: settings.format,
      quality: settings.quality,
      outputDir: settings.outputDir,
    });
  }, 350);
}

/* ---------- 拖拽 ---------- */

function pointerPos(event) {
  const rect = dom.canvas.getBoundingClientRect();
  return {
    x: event.clientX - rect.left,
    y: event.clientY - rect.top,
    width: rect.width,
    height: rect.height,
  };
}

function logoRect(width, height) {
  const logo = currentLogo();
  if (!logo || !logo.width) {
    return null;
  }
  const logoW = width * settings.sizePercent / 100;
  const logoH = logoW * logo.height / logo.width;
  const centerX = clamp(settings.x * width, logoW / 2, width - logoW / 2);
  const centerY = clamp(settings.y * height, logoH / 2, height - logoH / 2);
  return { x: centerX - logoW / 2, y: centerY - logoH / 2, width: logoW, height: logoH };
}

function onPointerDown(event) {
  if (!images.length) {
    return;
  }
  const pos = pointerPos(event);

  if (cropMode) {
    const crop = cropRect();
    const x = crop.x * pos.width;
    const y = crop.y * pos.height;
    const w = crop.w * pos.width;
    const h = crop.h * pos.height;
    const handle = 14;

    const corners = [
      ['lt', x, y],
      ['rt', x + w, y],
      ['lb', x, y + h],
      ['rb', x + w, y + h],
    ];
    let hit = '';
    corners.forEach(([name, cx, cy]) => {
      if (Math.abs(pos.x - cx) <= handle && Math.abs(pos.y - cy) <= handle) {
        hit = name;
      }
    });

    if (hit) {
      cropDrag = { mode: 'resize', corner: hit, width: pos.width, height: pos.height };
    } else if (!isWholeImage() && pos.x >= x && pos.x <= x + w && pos.y >= y && pos.y <= y + h) {
      cropDrag = { mode: 'move', dx: pos.x - x, dy: pos.y - y, width: pos.width, height: pos.height };
    } else {
      // 整图状态下任意位置按下都直接开始拉新框。
      cropDrag = { mode: 'new', startX: pos.x, startY: pos.y, width: pos.width, height: pos.height };
    }
    dom.canvas.setPointerCapture(event.pointerId);
    dom.canvas.classList.add('is-cropping');
    return;
  }

  const rect = logoRect(pos.width, pos.height);
  if (!rect) {
    return;
  }
  const inside =
    pos.x >= rect.x - 8 && pos.x <= rect.x + rect.width + 8 &&
    pos.y >= rect.y - 8 && pos.y <= rect.y + rect.height + 8;
  if (!inside) {
    return;
  }
  drag = {
    offsetX: pos.x - (rect.x + rect.width / 2),
    offsetY: pos.y - (rect.y + rect.height / 2),
    width: pos.width,
    height: pos.height,
  };
  dom.canvas.setPointerCapture(event.pointerId);
  dom.canvas.classList.add('is-dragging');
}

function applyCropDrag(pos) {
  const px = clamp(pos.x / pos.width, 0, 1);
  const py = clamp(pos.y / pos.height, 0, 1);
  const rel = lockedAspect();

  if (cropDrag.mode === 'new') {
    if (rel > 0) {
      // 固定比例：以按下点为起点往外框，宽高由比例决定。
      const box = aspectBox(
        clamp(cropDrag.startX / cropDrag.width, 0, 1),
        clamp(cropDrag.startY / cropDrag.height, 0, 1),
        px,
        py,
        rel,
      );
      if (box) {
        settings.crop = box;
      }
      return;
    }
    const x1 = Math.min(cropDrag.startX, pos.x) / pos.width;
    const x2 = Math.max(cropDrag.startX, pos.x) / pos.width;
    const y1 = Math.min(cropDrag.startY, pos.y) / pos.height;
    const y2 = Math.max(cropDrag.startY, pos.y) / pos.height;
    settings.crop = {
      x: clamp(x1, 0, 1),
      y: clamp(y1, 0, 1),
      w: clamp(x2 - x1, 0.02, 1 - clamp(x1, 0, 1)),
      h: clamp(y2 - y1, 0.02, 1 - clamp(y1, 0, 1)),
    };
    return;
  }

  if (cropDrag.mode === 'move') {
    const crop = cropRect();
    settings.crop = {
      x: clamp((pos.x - cropDrag.dx) / pos.width, 0, 1 - crop.w),
      y: clamp((pos.y - cropDrag.dy) / pos.height, 0, 1 - crop.h),
      w: crop.w,
      h: crop.h,
    };
    return;
  }

  if (rel > 0) {
    // 固定比例：对角保持不动，拖动的角按比例伸缩。
    const crop = cropRect();
    const left = cropDrag.corner === 'lt' || cropDrag.corner === 'lb';
    const top = cropDrag.corner === 'lt' || cropDrag.corner === 'rt';
    const box = aspectBox(left ? crop.x + crop.w : crop.x, top ? crop.y + crop.h : crop.y, px, py, rel);
    if (box) {
      settings.crop = box;
    }
    return;
  }

  const crop = cropRect();
  let { x, y, w, h } = crop;
  if (cropDrag.corner === 'lt') {
    const nx = Math.min(px, x + w - 0.02);
    const ny = Math.min(py, y + h - 0.02);
    w += x - nx;
    h += y - ny;
    x = nx;
    y = ny;
  } else if (cropDrag.corner === 'rt') {
    w = Math.max(0.02, Math.min(px - x, 1 - x));
    const ny = Math.min(py, y + h - 0.02);
    h += y - ny;
    y = ny;
  } else if (cropDrag.corner === 'lb') {
    h = Math.max(0.02, Math.min(py - y, 1 - y));
    const nx = Math.min(px, x + w - 0.02);
    w += x - nx;
    x = nx;
  } else {
    w = Math.max(0.02, Math.min(px - x, 1 - x));
    h = Math.max(0.02, Math.min(py - y, 1 - y));
  }
  settings.crop = { x, y, w, h };
}

function onPointerMove(event) {
  const pos = pointerPos(event);

  if (cropMode && cropDrag) {
    applyCropDrag(pos);
    syncCropUI();
    drawPreview();
    return;
  }

  if (cropMode) {
    return;
  }

  if (!drag) {
    return;
  }
  settings.x = clamp((pos.x - drag.offsetX) / drag.width, 0, 1);
  settings.y = clamp((pos.y - drag.offsetY) / drag.height, 0, 1);
  syncControls();
  drawPreview();
}

function onPointerUp(event) {
  if (cropMode && cropDrag) {
    // 有些情况下（窗口未激活）浏览器不会派发中间的 pointermove，
    // 这里用抬起位置再算一次，保证最终裁剪框与鼠标轨迹一致。
    applyCropDrag(pointerPos(event));
    cropDrag = null;
    stageGuard = Date.now();
    if (dom.canvas.hasPointerCapture(event.pointerId)) {
      dom.canvas.releasePointerCapture(event.pointerId);
    }
    settings.crop = cropRect();
    syncCropUI();
    drawPreview();
    return;
  }

  if (!drag) {
    return;
  }
  const pos = pointerPos(event);
  settings.x = clamp((pos.x - drag.offsetX) / drag.width, 0, 1);
  settings.y = clamp((pos.y - drag.offsetY) / drag.height, 0, 1);
  drag = null;
  stageGuard = Date.now();
  dom.canvas.classList.remove('is-dragging');
  if (dom.canvas.hasPointerCapture(event.pointerId)) {
    dom.canvas.releasePointerCapture(event.pointerId);
  }
  persist();
}

/* ---------- 导出 ---------- */

function renderFull(image) {
  const crop = cropRect();
  const sourceX = crop.x * image.width;
  const sourceY = crop.y * image.height;
  const sourceW = Math.max(1, Math.round(crop.w * image.width));
  const sourceH = Math.max(1, Math.round(crop.h * image.height));

  const canvas = document.createElement('canvas');
  canvas.width = sourceW;
  canvas.height = sourceH;
  const ctx = canvas.getContext('2d');

  if (settings.format === 'jpg') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.drawImage(image.img, sourceX, sourceY, sourceW, sourceH, 0, 0, sourceW, sourceH);
  drawLogo(ctx, sourceW, sourceH);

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
  dom.progressFill.style.width = `${Math.round(ratio * 100)}%`;
  dom.progressText.textContent = text;
}

async function exportImages() {
  if (busy || images.length === 0) {
    return;
  }
  busy = true;
  dom.exportBtn.disabled = true;
  clearResults();

  let done = 0;
  for (let index = 0; index < images.length; index += 1) {
    const image = images[index];
    setProgress(index / images.length, `正在处理 ${index + 1}/${images.length}：${image.name}`);
    await nextFrame();

    const dataURL = renderFull(image);
    const base = image.name.replace(/\.[^.]+$/, '');
    const saved = await callApp('SaveRenderedImage', settings.outputDir, `${base}-logo`, dataURL);
    if (saved) {
      addResult(saved);
      done += 1;
    }
  }

  setProgress(1, `完成，已输出 ${done} 张`);
  busy = false;
  dom.exportBtn.disabled = images.length === 0;
  if (done > 0) {
    showToast(`已导出 ${done} 张到 ${settings.outputDir}`);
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

function buildPositionGrid() {
  GRID_POSITIONS.forEach(([gx, gy], index) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'grid-dot';
    btn.title = ['左上', '上中', '右上', '左中', '居中', '右中', '左下', '下中', '右下'][index];
    btn.setAttribute('aria-label', btn.title);
    btn.addEventListener('click', () => {
      settings.x = gx;
      settings.y = gy;
      syncControls();
      drawPreview();
      persist();
    });
    dom.grid.append(btn);
  });
}

function bindEvents() {
  dom.clearBtn.addEventListener('click', clearImages);
  dom.outPick.addEventListener('click', pickOutputDir);
  dom.exportBtn.addEventListener('click', exportImages);
  dom.openDirBtn.addEventListener('click', () => callApp('OpenFolder', settings.outputDir));
  dom.cropToggle.addEventListener('click', () => setCropMode(true));
  dom.cropApply.addEventListener('click', applyCrop);
  dom.cropCancel.addEventListener('click', cancelCrop);
  dom.cropReset.addEventListener('click', resetCrop);

  // 角上的操作按钮贴在预览区里，点它们不要顺带触发选图
  dom.stageActions.addEventListener('click', (event) => event.stopPropagation());

  // 预览区本身就是选图入口：空态点它选图，已有图点它换一批
  dom.stage.addEventListener('click', () => {
    if (cropMode || Date.now() - stageGuard < 250) {
      return;
    }
    pickImages();
  });

  dom.cropAspects.querySelectorAll('.segment').forEach((btn) => {
    btn.addEventListener('click', () => setCropAspect(btn.dataset.aspect));
  });

  dom.logoOptions.querySelectorAll('.logo-option').forEach((btn) => {
    btn.addEventListener('click', () => setLogo(btn.dataset.logo));
  });

  dom.sizeInput.addEventListener('input', () => {
    settings.sizePercent = Number(dom.sizeInput.value);
    syncControls();
    drawPreview();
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

  dom.canvas.addEventListener('pointerdown', onPointerDown);
  dom.canvas.addEventListener('pointermove', onPointerMove);
  dom.canvas.addEventListener('pointerup', onPointerUp);
  dom.canvas.addEventListener('pointercancel', onPointerUp);

  window.addEventListener('resize', () => {
    if (!dom.view.hidden) {
      drawPreview();
    }
  });
}

async function ensureSettings() {
  const remote = await callApp('GetImageLogoSettings');
  if (remote) {
    Object.assign(settings, remote);
  }
}

export async function initImageLogoView() {
  if (initialized) {
    drawPreview();
    return;
  }
  initialized = true;

  dom.view = document.getElementById('logoView');
  dom.back = document.getElementById('logoBack');
  dom.stage = document.getElementById('logoStage');
  dom.stageEmpty = document.getElementById('logoStageEmpty');
  dom.stageHint = document.getElementById('logoStageHint');
  dom.canvas = document.getElementById('logoCanvas');
  dom.thumbs = document.getElementById('logoThumbs');
  dom.countChip = document.getElementById('logoCountChip');
  dom.clearBtn = document.getElementById('logoClear');
  dom.logoOptions = document.getElementById('logoOptions');
  dom.customThumb = document.getElementById('logoCustomThumb');
  dom.customEmpty = document.getElementById('logoCustomEmpty');
  dom.customNote = document.getElementById('logoCustomNote');
  dom.grid = document.getElementById('logoGrid');
  dom.sizeInput = document.getElementById('logoSize');
  dom.sizeValue = document.getElementById('logoSizeValue');
  dom.sizeChip = document.getElementById('logoSizeChip');
  dom.formatGroup = document.getElementById('logoFormat');
  dom.qualityRow = document.getElementById('logoQualityRow');
  dom.qualityInput = document.getElementById('logoQuality');
  dom.qualityValue = document.getElementById('logoQualityValue');
  dom.outDir = document.getElementById('logoOutDir');
  dom.outPick = document.getElementById('logoOutPick');
  dom.exportBtn = document.getElementById('logoExport');
  dom.progress = document.getElementById('logoProgress');
  dom.progressFill = document.getElementById('logoProgressFill');
  dom.progressText = document.getElementById('logoProgressText');
  dom.results = document.getElementById('logoResults');
  dom.resultCard = document.getElementById('logoResultCard');
  dom.resultChip = document.getElementById('logoResultChip');
  dom.openDirBtn = document.getElementById('logoOpenDir');
  dom.cropToggle = document.getElementById('logoCropToggle');
  dom.cropReset = document.getElementById('logoCropReset');
  dom.cropChip = document.getElementById('logoCropChip');
  dom.cropAspects = document.getElementById('logoCropAspect');
  dom.cropCard = document.getElementById('logoCropCard');
  dom.cropApply = document.getElementById('logoCropApply');
  dom.cropCancel = document.getElementById('logoCropCancel');
  dom.stageActions = document.getElementById('logoStageActions');

  buildPositionGrid();
  bindEvents();

  await ensureSettings();

  try {
    const [color, white] = await Promise.all([
      loadImage(LOGO_SOURCES.color),
      loadImage(LOGO_SOURCES.white),
    ]);
    logoImages.color = color;
    logoImages.white = white;
  } catch (error) {
    showToast('内置 logo 加载失败');
  }

  if (settings.customLogo) {
    try {
      logoImages.custom = await loadImage(settings.customLogo);
    } catch (error) {
      logoImages.custom = null;
      settings.customLogo = '';
    }
  }

  syncLogoOptions();
  syncControls();
  syncCropUI();
  renderThumbs();
  drawPreview();
}
