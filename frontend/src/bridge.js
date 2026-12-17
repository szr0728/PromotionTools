// 与 Go 后端通信的小桥：统一取绑定、统一报错提示。
const toastEl = document.getElementById('toast');
let toastTimer = 0;

export function showToast(message) {
  toastEl.textContent = message;
  toastEl.classList.add('is-visible');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toastEl.classList.remove('is-visible');
  }, 2200);
}

export function appApi(name) {
  const api = window.go?.main?.App;
  return api && typeof api[name] === 'function' ? api[name] : null;
}

export async function callApp(name, ...args) {
  const fn = appApi(name);
  if (!fn) {
    showToast('请在桌面应用里使用这个功能');
    return undefined;
  }
  try {
    return await fn(...args);
  } catch (error) {
    showToast(String(error?.message || error || '操作失败'));
    return undefined;
  }
}
