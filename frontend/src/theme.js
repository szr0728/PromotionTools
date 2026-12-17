// 主题：切换只改 html[data-theme]，颜色全部由 CSS 令牌接管。
import { callApp } from './bridge.js';

export const THEMES = ['cream', 'white', 'morandi', 'peach', 'night'];
const FALLBACK_KEY = 'toolbox.theme';

let current = 'cream';
let bound = false;

function themeButtons() {
  return document.querySelectorAll('#themeGrid .theme-option');
}

export function applyTheme(id) {
  const theme = THEMES.includes(id) ? id : 'cream';
  current = theme;
  document.documentElement.dataset.theme = theme;
  themeButtons().forEach((btn) => {
    const active = btn.dataset.theme === theme;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-checked', active ? 'true' : 'false');
  });
}

function bindPicker() {
  if (bound) {
    return;
  }
  bound = true;
  themeButtons().forEach((btn) => {
    btn.addEventListener('click', async () => {
      applyTheme(btn.dataset.theme);
      try {
        window.localStorage.setItem(FALLBACK_KEY, btn.dataset.theme);
      } catch (error) {
        /* 忽略隐私模式下的存储异常 */
      }
      await callApp('SaveTheme', btn.dataset.theme);
    });
  });
}

// 启动时先按本地缓存上色，避免等后端返回时闪一下默认主题。
export async function initTheme() {
  let cached = '';
  try {
    cached = window.localStorage.getItem(FALLBACK_KEY) || '';
  } catch (error) {
    cached = '';
  }
  if (cached) {
    applyTheme(cached);
  }
  bindPicker();

  const saved = await callApp('GetTheme');
  if (saved && saved.theme) {
    applyTheme(saved.theme);
    try {
      window.localStorage.setItem(FALLBACK_KEY, saved.theme);
    } catch (error) {
      /* 同上 */
    }
  }
}
