import {
  categories as fallbackCategories,
  modules as fallbackModules,
  statusText,
} from './modules.js';
import { callApp, showToast } from './bridge.js';
import { initImageLogoView } from './imageLogo.js';
import { initPdfToolView } from './pdfTool.js';
import { initWatermarkView } from './watermark.js';
import { initTheme } from './theme.js';

const root = document.documentElement;
const nav = document.getElementById('categoryNav');
const grid = document.getElementById('moduleGrid');
const toolsView = document.getElementById('toolsView');
const settingsView = document.getElementById('settingsView');
const nameEl = document.getElementById('categoryName');
const noteEl = document.getElementById('categoryNote');
const countEl = document.getElementById('moduleCount');
const emptyHint = document.getElementById('emptyHint');
const collapseBtn = document.getElementById('collapseBtn');
const titlebar = document.getElementById('titlebar');
const winMin = document.getElementById('winMin');
const winMax = document.getElementById('winMax');
const winClose = document.getElementById('winClose');
const iconMax = winMax.querySelector('.icon-max');
const iconRestore = winMax.querySelector('.icon-restore');
const runtimeApi = window.runtime ?? {};
const settingsBtn = document.getElementById('settingsBtn');
const aboutBtn = document.getElementById('aboutBtn');
const settingsAboutBtn = document.getElementById('settingsAboutBtn');
const versionText = document.getElementById('versionText');
const aboutModal = document.getElementById('aboutModal');
const aboutClose = document.getElementById('aboutClose');
const aboutOk = document.getElementById('aboutOk');
const aboutTitle = document.getElementById('aboutTitle');
const aboutVersion = document.getElementById('aboutVersion');
const aboutDesc = document.getElementById('aboutDesc');
const aboutRuntime = document.getElementById('aboutRuntime');
const aboutMetaVersion = document.getElementById('aboutMetaVersion');

const suffixView = document.getElementById('suffixView');
const logoView = document.getElementById('logoView');
const pdfView = document.getElementById('pdfView');
const watermarkView = document.getElementById('watermarkView');
const logoBack = document.getElementById('logoBack');
const pdfBack = document.getElementById('pdfBack');
const watermarkBack = document.getElementById('wtBack');
const suffixBack = document.getElementById('suffixBack');
const tabInsert = document.getElementById('tabInsert');
const tabSettings = document.getElementById('tabSettings');
const insertPane = document.getElementById('suffixInsertPane');
const settingsPane = document.getElementById('suffixSettingsPane');
const segmentList = document.getElementById('segmentList');
const orderHint = document.getElementById('orderHint');
const copyAllBtn = document.getElementById('copyAllBtn');
const fieldGroups = document.getElementById('fieldGroups');
const orderList = document.getElementById('orderList');
const saveStatus = document.getElementById('saveStatus');
const discardModal = document.getElementById('discardModal');
const discardStay = document.getElementById('discardStay');
const discardLeave = document.getElementById('discardLeave');
const tplReset = document.getElementById('tplReset');
const tplSave = document.getElementById('tplSave');
const cfgExport = document.getElementById('cfgExport');
const cfgImport = document.getElementById('cfgImport');

const COLLAPSE_KEY = 'toolbox.sidebar.collapsed';

let catalog = { categories: fallbackCategories, modules: fallbackModules };
let activeCategoryId = fallbackCategories[0]?.id ?? '';
let currentView = 'tools';
let lastFocused = null;

// 尾缀模块状态：fields 是后端给的定义，values 是界面上的当前填写值（可能未保存）。
let suffixState = { fields: [], groups: [], segments: [], order: [] };
let suffixValues = {};
let savedValues = {};
let suffixDirty = false;
let suffixLoaded = false;
let pendingNav = null;

function modulesOf(categoryId) {
  return catalog.modules.filter((item) => item.category === categoryId);
}

/* ---------- 侧边栏收起 / 展开 ---------- */

function isCollapsed() {
  return root.classList.contains('is-collapsed');
}

function setCollapsed(collapsed, persist = true) {
  root.classList.toggle('is-collapsed', collapsed);
  const label = collapsed ? '展开侧边栏' : '收起侧边栏';
  collapseBtn.setAttribute('aria-expanded', String(!collapsed));
  collapseBtn.setAttribute('aria-label', label);
  collapseBtn.title = label;

  if (persist) {
    try {
      localStorage.setItem(COLLAPSE_KEY, collapsed ? '1' : '0');
    } catch (error) {
      /* 存不下就只在本次会话生效 */
    }
  }
}

/* ---------- 自绘标题栏窗口控制 ---------- */

function hasRuntime(name) {
  return typeof runtimeApi[name] === 'function';
}

async function syncMaximisedState() {
  if (!hasRuntime('WindowIsMaximised')) {
    return;
  }
  try {
    const maximised = await runtimeApi.WindowIsMaximised();
    iconMax.classList.toggle('is-hidden', Boolean(maximised));
    iconRestore.classList.toggle('is-hidden', !maximised);
    const label = maximised ? '还原' : '最大化';
    winMax.setAttribute('aria-label', label);
    winMax.title = label;
    root.classList.toggle('is-maximised', Boolean(maximised));
  } catch (error) {
    /* 状态读取失败时保留当前图标 */
  }
}

winMin.addEventListener('click', () => {
  if (hasRuntime('WindowMinimise')) {
    runtimeApi.WindowMinimise();
  }
});

winMax.addEventListener('click', () => {
  if (hasRuntime('WindowToggleMaximise')) {
    runtimeApi.WindowToggleMaximise();
    window.setTimeout(syncMaximisedState, 220);
  }
});

winClose.addEventListener('click', () => {
  if (hasRuntime('Quit')) {
    runtimeApi.Quit();
  }
});

titlebar.addEventListener('dblclick', (event) => {
  if (event.target.closest('.win-btn, .titlebar-collapse')) {
    return;
  }
  if (hasRuntime('WindowToggleMaximise')) {
    runtimeApi.WindowToggleMaximise();
    window.setTimeout(syncMaximisedState, 220);
  }
});

window.addEventListener('resize', syncMaximisedState);

/* ---------- 分类导航 ---------- */

function renderNav() {
  nav.replaceChildren();
  const label = document.createElement('span');
  label.className = 'nav-label';
  label.textContent = '分类';
  nav.append(label);

  catalog.categories.forEach((category) => {
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'nav-item';
    item.dataset.category = category.id;
    item.title = category.name;
    const active =
      currentView !== 'settings' && category.id === activeCategoryId;
    if (active) {
      item.classList.add('is-active');
      item.setAttribute('aria-current', 'true');
    }

    const icon = document.createElement('span');
    icon.className = 'nav-icon';
    icon.textContent = category.icon || category.name.slice(0, 1);

    const text = document.createElement('span');
    text.className = 'nav-text';
    text.textContent = category.name;

    item.append(icon, text);
    item.addEventListener('click', () => guardLeave(() => showToolsView(category.id)));
    nav.append(item);
  });

  settingsBtn.classList.toggle('is-active', currentView === 'settings');
  if (currentView === 'settings') {
    settingsBtn.setAttribute('aria-current', 'true');
  } else {
    settingsBtn.removeAttribute('aria-current');
  }
}

// 键盘：上下键 / Home / End 在分类之间移动并切换
nav.addEventListener('keydown', (event) => {
  const items = [...nav.querySelectorAll('.nav-item')];
  const index = items.indexOf(document.activeElement);
  if (index === -1) {
    return;
  }

  let next = -1;
  if (event.key === 'ArrowDown') {
    next = (index + 1) % items.length;
  } else if (event.key === 'ArrowUp') {
    next = (index - 1 + items.length) % items.length;
  } else if (event.key === 'Home') {
    next = 0;
  } else if (event.key === 'End') {
    next = items.length - 1;
  }

  if (next === -1) {
    return;
  }
  event.preventDefault();
  items[next].focus();
  showToolsView(items[next].dataset.category);
});

/* ---------- 内容区 ---------- */

function renderGrid() {
  const category = catalog.categories.find((item) => item.id === activeCategoryId);
  const list = category ? modulesOf(category.id) : [];

  nameEl.textContent = category ? category.name : '工具';
  noteEl.textContent = category ? category.note : '';
  countEl.textContent = String(list.length);
  grid.replaceChildren();
  emptyHint.hidden = list.length > 0;

  list.forEach((module, index) => {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = `card accent-${module.accent || 'pink'}`;
    card.style.animationDelay = `${index * 60}ms`;

    const head = document.createElement('div');
    head.className = 'card-head';

    const icon = document.createElement('span');
    icon.className = 'card-icon';
    icon.textContent = module.icon || module.name.slice(0, 1);
    head.append(icon);

    const badge = document.createElement('span');
    badge.className = 'card-badge';
    badge.textContent = statusText[module.status] || statusText.planned;
    head.append(badge);

    const title = document.createElement('h3');
    title.textContent = module.name;

    const desc = document.createElement('p');
    desc.textContent = module.description;

    card.append(head, title, desc);
    card.addEventListener('click', () => {
      if (module.id === 'wechat-suffix') {
        showSuffixView();
        return;
      }
      if (module.id === 'image-logo') {
        showLogoView();
        return;
      }
      if (module.id === 'pdf-to-image') {
        showPdfView();
        return;
      }
      // 图片加水印的实现暂不开放：注册状态是 planned，入口只提示「正在开发中」。
      showToast(`「${module.name}」正在开发中，敬请期待`);
    });

    grid.append(card);
  });

  if (list.length > 0) {
    const placeholder = document.createElement('div');
    placeholder.className = 'placeholder-card';

    const mark = document.createElement('span');
    mark.className = 'placeholder-mark';
    mark.textContent = '＋';

    const title = document.createElement('strong');
    title.textContent = '更多工具开发中';

    const hint = document.createElement('small');
    hint.textContent = '该分类会持续扩充';

    placeholder.append(mark, title, hint);
    grid.append(placeholder);
  }
}

function showToolsView(categoryId) {
  if (categoryId) {
    activeCategoryId = categoryId;
  }
  currentView = 'tools';
  toolsView.hidden = false;
  suffixView.hidden = true;
  logoView.hidden = true;
  pdfView.hidden = true;
  watermarkView.hidden = true;
  settingsView.hidden = true;
  renderNav();
  renderGrid();
}

function showSuffixView(tab = 'insert') {
  currentView = 'suffix';
  toolsView.hidden = true;
  logoView.hidden = true;
  pdfView.hidden = true;
  watermarkView.hidden = true;
  settingsView.hidden = true;
  suffixView.hidden = false;
  renderNav();
  ensureSuffixState().then((ok) => {
    if (!ok) {
      return;
    }
    renderSuffixPanel();
    setSuffixTab(tab);
  });
}

function showLogoView() {
  currentView = 'logo';
  activeCategoryId = 'image';
  toolsView.hidden = true;
  suffixView.hidden = true;
  pdfView.hidden = true;
  watermarkView.hidden = true;
  settingsView.hidden = true;
  logoView.hidden = false;
  renderNav();
  initImageLogoView();
}

function showPdfView() {
  currentView = 'pdf';
  activeCategoryId = 'doc';
  toolsView.hidden = true;
  suffixView.hidden = true;
  logoView.hidden = true;
  watermarkView.hidden = true;
  settingsView.hidden = true;
  pdfView.hidden = false;
  renderNav();
  initPdfToolView();
}

function showWatermarkView() {
  currentView = 'watermark';
  activeCategoryId = 'image';
  toolsView.hidden = true;
  suffixView.hidden = true;
  logoView.hidden = true;
  pdfView.hidden = true;
  settingsView.hidden = true;
  watermarkView.hidden = false;
  renderNav();
  initWatermarkView();
}

function showSettingsView() {
  currentView = 'settings';
  toolsView.hidden = true;
  suffixView.hidden = true;
  logoView.hidden = true;
  pdfView.hidden = true;
  watermarkView.hidden = true;
  settingsView.hidden = false;
  renderNav();
}

function setSuffixTab(tab) {
  const isSettings = tab === 'settings';
  tabInsert.classList.toggle('is-active', !isSettings);
  tabSettings.classList.toggle('is-active', isSettings);
  tabInsert.setAttribute('aria-selected', String(!isSettings));
  tabSettings.setAttribute('aria-selected', String(isSettings));
  insertPane.hidden = isSettings;
  settingsPane.hidden = !isSettings;
  if (isSettings) {
    renderSuffixSettings();
  }
}

/* ---------- 公众号尾缀：后端数据 ---------- */

function escapeHTML(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function applySuffixState(state) {
  suffixState = {
    fields: [...(state.fields || [])],
    groups: [...(state.groups || [])],
    segments: [...(state.segments || [])],
    order: [...(state.order || [])],
  };
  suffixValues = {};
  suffixState.fields.forEach((field) => {
    suffixValues[field.id] = field.value ?? '';
  });
  savedValues = { ...suffixValues };
  suffixDirty = false;
  suffixLoaded = true;
}

async function ensureSuffixState(force = false) {
  if (suffixLoaded && !force) {
    return true;
  }
  const state = await callApp('GetSuffixSettings');
  if (!state) {
    return false;
  }
  applySuffixState(state);
  return true;
}

function labelOf(id) {
  return suffixState.segments.find((segment) => segment.id === id)?.label || id;
}

/* ---------- 公众号尾缀：插入页 ---------- */

function renderSuffixPanel() {
  segmentList.replaceChildren();

  suffixState.segments.forEach((segment) => {
    const row = document.createElement('article');
    row.className = 'segment-row';

    const icon = document.createElement('span');
    icon.className = 'segment-icon';
    icon.textContent = segment.label.slice(0, 1);

    const text = document.createElement('div');
    text.className = 'segment-text';
    const title = document.createElement('strong');
    title.textContent = segment.label;
    const note = document.createElement('p');
    note.textContent = segment.note;
    text.append(title, note);

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'segment-btn';
    button.textContent = `插入${segment.label}`;
    button.addEventListener('click', () => requestCopy([segment.id]));

    row.append(icon, text, button);
    segmentList.append(row);
  });

  const labels = suffixState.order.map((id) => labelOf(id)).filter(Boolean);
  orderHint.textContent = labels.length
    ? `按「${labels.join(' → ')}」的顺序一次复制`
    : '按当前顺序一次复制全部内容';
}

function copyTargetName(ids) {
  const labels = ids.map((id) => `「${labelOf(id)}」`).join('');
  return labels || '内容';
}

async function requestCopy(ids) {
  const result = await callApp('CopySegments', ids);
  if (!result || !result.copied) {
    return;
  }
  showToast(`已复制${copyTargetName(ids)}，去公众号编辑器 Ctrl+V 粘贴`);
}

/* ---------- 公众号尾缀：设置页 ---------- */

function setSaveStatus(state, text) {
  saveStatus.dataset.state = state;
  saveStatus.textContent = text;
}

function markDirty() {
  suffixDirty = true;
  setSaveStatus('dirty', '有未保存的改动');
}

function renderSuffixSettings() {
  renderFieldGroups();
  renderOrderList();
  if (!suffixDirty) {
    setSaveStatus('saved', '当前内容已保存');
  }
}

function renderFieldGroups() {
  fieldGroups.replaceChildren();
  const groups = suffixState.groups.length
    ? suffixState.groups
    : suffixState.segments.map((segment) => ({ name: segment.label, note: segment.note }));

  // 被内容字段当作「名称」的标签字段并进同一行，不再单独成行
  const nameFieldIds = new Set(
    suffixState.fields.map((field) => field.nameField).filter(Boolean),
  );

  groups.forEach((group) => {
    const fields = suffixState.fields.filter(
      (field) => (field.group || labelOf(field.segment)) === group.name && !nameFieldIds.has(field.id),
    );
    if (fields.length === 0) {
      return;
    }

    const card = document.createElement('section');
    card.className = 'field-card';

    const head = document.createElement('header');
    head.className = 'field-card-head';
    const title = document.createElement('h3');
    title.textContent = group.name;
    const note = document.createElement('p');
    note.textContent = group.note;
    head.append(title, note);

    const grid = document.createElement('div');
    grid.className = 'field-grid';

    // 每张卡片先给一行两栏的表头，下面的行与它对齐
    const headRow = document.createElement('div');
    headRow.className = 'field-row is-head';
    const nameHead = document.createElement('span');
    nameHead.className = 'field-head';
    nameHead.textContent = '名称（模板里的文字）';
    const valueHead = document.createElement('span');
    valueHead.className = 'field-head';
    valueHead.textContent = '内容';
    headRow.append(nameHead, valueHead);
    grid.append(headRow);

    fields.forEach((field) => grid.append(buildFieldRow(field)));

    card.append(head, grid);
    fieldGroups.append(card);
  });
}

// 一行两栏：左栏是名称（能改模板文字的就给输入框，否则显示说明），右栏是内容。
function buildFieldRow(field) {
  const block = field.kind === 'textarea' || field.kind === 'image';
  const row = document.createElement('div');
  row.className = `field-row${block ? ' is-block' : ''}`;

  const nameCell = document.createElement('div');
  nameCell.className = 'field-name';

  if (field.nameField) {
    const nameInput = document.createElement('input');
    nameInput.type = 'text';
    nameInput.className = 'field-input';
    nameInput.id = `field-${field.nameField}`;
    nameInput.value = suffixValues[field.nameField] ?? '';
    nameInput.setAttribute('aria-label', `${field.label}：名称`);
    nameInput.addEventListener('input', () => {
      suffixValues[field.nameField] = nameInput.value;
      markDirty();
    });
    nameCell.append(nameInput);
  } else {
    const caption = document.createElement('span');
    caption.className = 'field-caption';
    caption.textContent = field.label;
    caption.title = field.label;
    nameCell.append(caption);
  }

  const valueCell = document.createElement('div');
  valueCell.className = 'field-value';
  valueCell.append(buildValueControl(field));

  if (field.hint && field.kind !== 'image') {
    const hint = document.createElement('p');
    hint.className = 'field-hint';
    hint.textContent = field.hint;
    valueCell.append(hint);
  }

  row.append(nameCell, valueCell);
  return row;
}

function buildValueControl(field) {
  const value = suffixValues[field.id] ?? '';

  if (field.kind === 'image') {
    const box = document.createElement('div');
    box.className = 'image-field';

    const slot = document.createElement('div');
    slot.className = 'image-slot';

    const thumb = document.createElement('img');
    thumb.className = 'image-thumb';
    thumb.id = `thumb-${field.id}`;
    thumb.alt = field.label;

    const fallback = document.createElement('span');
    fallback.className = 'image-fallback';
    fallback.textContent = '暂无预览';
    fallback.hidden = true;

    thumb.addEventListener('error', () => {
      thumb.hidden = true;
      fallback.hidden = false;
    });
    thumb.addEventListener('load', () => {
      thumb.hidden = false;
      fallback.hidden = true;
    });

    // 模板内置的是远程图片（公众号图床有防盗链），本地上传的才是 data URI
    if (value.startsWith('data:')) {
      thumb.src = value;
    } else {
      thumb.hidden = true;
      fallback.hidden = false;
      fallback.textContent = '远程图片';
      slot.title = value;
    }

    slot.append(thumb, fallback);
    // 预览格本身就是换图入口，不再额外放「更换图片」按钮
    slot.classList.add('is-pickable');
    slot.setAttribute('role', 'button');
    slot.setAttribute('tabindex', '0');
    slot.title = '点击更换图片';
    slot.addEventListener('click', () => pickImage(field.id));
    slot.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        pickImage(field.id);
      }
    });

    const hint = document.createElement('span');
    hint.className = 'field-hint';
    hint.textContent = field.hint ? `${field.hint}，点图可换` : '点击图片更换，选本地图片后自动内嵌';

    box.append(slot, hint);
    return box;
  }

  const control = buildInputControl(field, value);

  if (field.kind === 'number' && field.unit) {
    const row = document.createElement('div');
    row.className = 'input-with-unit';
    const unit = document.createElement('span');
    unit.className = 'field-unit';
    unit.textContent = field.unit;
    row.append(control, unit);
    return row;
  }

  return control;
}

function buildInputControl(field, value) {
  let control;
  if (field.kind === 'textarea') {
    control = document.createElement('textarea');
    control.rows = 4;
  } else {
    control = document.createElement('input');
    if (field.kind === 'number') {
      control.type = 'number';
      control.step = 'any';
    } else if (field.kind === 'date') {
      control.type = 'date';
      control.classList.add('is-date');
    } else {
      control.type = 'text';
    }
  }
  control.id = `field-${field.id}`;
  control.className = 'field-input';
  control.value = value;
  control.setAttribute('aria-label', field.label);
  control.addEventListener('input', () => {
    suffixValues[field.id] = control.value;
    markDirty();
  });
  return control;
}

async function pickImage(fieldId) {
  const dataUri = await callApp('PickSuffixImage');
  if (!dataUri) {
    return;
  }
  suffixValues[fieldId] = dataUri;
  const thumb = document.getElementById(`thumb-${fieldId}`);
  if (thumb) {
    thumb.hidden = false;
    thumb.src = dataUri;
    const slot = thumb.parentElement;
    slot?.querySelector('.image-fallback')?.setAttribute('hidden', '');
  }
  markDirty();
  showToast('图片已更换，点「保存」后生效');
}

function renderOrderList() {
  orderList.replaceChildren();
  suffixState.order.forEach((id, index) => {
    const chip = document.createElement('div');
    chip.className = 'order-chip';

    const orderIndex = document.createElement('span');
    orderIndex.className = 'order-index';
    orderIndex.textContent = String(index + 1);

    const name = document.createElement('span');
    name.className = 'order-name';
    name.textContent = labelOf(id);

    const up = document.createElement('button');
    up.type = 'button';
    up.className = 'order-move';
    up.textContent = '↑';
    up.title = '上移';
    up.disabled = index === 0;
    up.addEventListener('click', () => moveOrder(index, -1));

    const down = document.createElement('button');
    down.type = 'button';
    down.className = 'order-move';
    down.textContent = '↓';
    down.title = '下移';
    down.disabled = index === suffixState.order.length - 1;
    down.addEventListener('click', () => moveOrder(index, 1));

    chip.append(orderIndex, name, up, down);
    orderList.append(chip);
  });
}

function moveOrder(index, delta) {
  const next = index + delta;
  if (next < 0 || next >= suffixState.order.length) {
    return;
  }
  const list = suffixState.order;
  [list[index], list[next]] = [list[next], list[index]];
  markDirty();
  renderOrderList();
  renderSuffixPanel();
}

async function saveSuffix() {
  const state = await callApp('SaveSuffixSettings', {
    fields: suffixValues,
    order: suffixState.order,
  });
  if (!state) {
    return;
  }
  applySuffixState(state);
  renderSuffixPanel();
  renderSuffixSettings();
  const now = new Date();
  const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  setSaveStatus('saved', `已保存 ${time}`);
  showToast('已保存');
}

async function resetFields() {
  const defaults = await callApp('ResetSuffixFields');
  if (!defaults) {
    return;
  }
  suffixValues = { ...defaults };
  markDirty();
  renderSuffixSettings();
  showToast('已恢复内置内容，点「保存」后生效');
}

async function exportConfig() {
  const path = await callApp('ExportSuffixSettings');
  if (!path) {
    return;
  }
  showToast(`配置已导出到 ${path}`);
}

async function importConfig() {
  const result = await callApp('ImportSuffixSettings');
  if (!result || !result.imported) {
    return;
  }
  applySuffixState(result.state);
  renderSuffixPanel();
  renderSuffixSettings();
  showToast('配置已导入');
}


/* ---------- 未保存改动：离开提示 ---------- */

function openDiscard(proceed) {
  pendingNav = proceed;
  lastFocused = document.activeElement;
  discardModal.hidden = false;
  document.body.classList.add('modal-open');
  discardModal.querySelector('.modal').focus();
}

function closeDiscard() {
  discardModal.hidden = true;
  document.body.classList.remove('modal-open');
  pendingNav = null;
  if (lastFocused && typeof lastFocused.focus === 'function') {
    lastFocused.focus();
  }
}

function guardLeave(proceed) {
  if (!suffixDirty) {
    proceed();
    return;
  }
  openDiscard(proceed);
}

function discardChanges() {
  const proceed = pendingNav;
  suffixValues = { ...savedValues };
  suffixDirty = false;
  closeDiscard();
  renderSuffixSettings();
  if (typeof proceed === 'function') {
    proceed();
  }
}

discardStay.addEventListener('click', closeDiscard);
discardLeave.addEventListener('click', discardChanges);
discardModal.addEventListener('click', (event) => {
  if (event.target === discardModal) {
    closeDiscard();
  }
});

/* ---------- 关于对话框 ---------- */

function focusableInModal() {
  return [...aboutModal.querySelectorAll('button')].filter((el) => !el.disabled);
}

function openAbout() {
  lastFocused = document.activeElement;
  aboutModal.hidden = false;
  document.body.classList.add('modal-open');
  aboutModal.querySelector('.modal').focus();
}

function closeAbout() {
  if (aboutModal.hidden) {
    return;
  }
  aboutModal.hidden = true;
  document.body.classList.remove('modal-open');
  if (lastFocused && typeof lastFocused.focus === 'function') {
    lastFocused.focus();
  }
}

aboutModal.addEventListener('keydown', (event) => {
  if (event.key !== 'Tab') {
    return;
  }
  const items = focusableInModal();
  if (items.length === 0) {
    return;
  }
  const first = items[0];
  const last = items[items.length - 1];
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
});

aboutModal.addEventListener('click', (event) => {
  if (event.target === aboutModal) {
    closeAbout();
  }
});

document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') {
    return;
  }
  if (!discardModal.hidden) {
    closeDiscard();
    return;
  }
  if (!aboutModal.hidden) {
    closeAbout();
  }
});

/* ---------- 数据加载 ---------- */

async function loadCatalog() {
  const binding = window.go?.main?.App?.GetCatalog;
  if (typeof binding !== 'function') {
    return;
  }

  try {
    const remote = await binding();
    if (!remote || !Array.isArray(remote.categories) || remote.categories.length === 0) {
      return;
    }
    catalog = {
      categories: remote.categories.map((item) => {
        const meta = fallbackCategories.find((c) => c.id === item.id) || {};
        return { ...meta, ...item, icon: meta.icon || item.name.slice(0, 1) };
      }),
      modules: (remote.modules || []).map((item) => {
        const meta = fallbackModules.find((m) => m.id === item.id) || {};
        return { ...meta, ...item, icon: meta.icon || item.name.slice(0, 1) };
      }),
    };
    activeCategoryId = catalog.categories[0].id;
  } catch (error) {
    console.warn('读取后端清单失败，使用前端清单兜底', error);
    catalog = { categories: fallbackCategories, modules: fallbackModules };
  }
}

async function loadAppInfo() {
  const binding = window.go?.main?.App?.GetAppInfo;
  if (typeof binding !== 'function') {
    return;
  }

  try {
    const info = await binding();
    if (!info) {
      return;
    }
    aboutTitle.textContent = info.name;
    aboutVersion.textContent = `v${info.version}`;
    aboutMetaVersion.textContent = info.version;
    aboutDesc.textContent = info.description;
    aboutRuntime.textContent = info.runtime;
    versionText.textContent = `v${info.version}`;
    // 有边框模式（FramelessWindow=false）下隐藏自绘标题栏，改用系统标题栏
    root.classList.toggle('is-framed', info.frameless === false);
  } catch (error) {
    console.warn('读取应用信息失败，使用内置文案', error);
  }
}

/* ---------- 事件绑定 ---------- */

collapseBtn.addEventListener('click', () => setCollapsed(!isCollapsed()));
settingsBtn.addEventListener('click', () => guardLeave(showSettingsView));
aboutBtn.addEventListener('click', openAbout);
settingsAboutBtn.addEventListener('click', openAbout);
aboutClose.addEventListener('click', closeAbout);
aboutOk.addEventListener('click', closeAbout);

suffixBack.addEventListener('click', () => guardLeave(() => showToolsView()));
logoBack.addEventListener('click', () => guardLeave(() => showToolsView()));
pdfBack.addEventListener('click', () => guardLeave(() => showToolsView()));
watermarkBack.addEventListener('click', () => guardLeave(() => showToolsView()));
tabInsert.addEventListener('click', () => guardLeave(() => setSuffixTab('insert')));
tabSettings.addEventListener('click', () => setSuffixTab('settings'));
copyAllBtn.addEventListener('click', () => requestCopy([...suffixState.order]));
tplSave.addEventListener('click', saveSuffix);
tplReset.addEventListener('click', resetFields);
cfgExport.addEventListener('click', exportConfig);
cfgImport.addEventListener('click', importConfig);

setCollapsed(isCollapsed(), false);

initTheme();

Promise.all([loadCatalog(), loadAppInfo()]).then(() => {
  renderNav();
  renderGrid();
  syncMaximisedState();
});
