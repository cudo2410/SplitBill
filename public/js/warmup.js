const PING_URL = '/api/ping';
const PING_TIMEOUT_MS = 8000;
const GRACE_MS = 2200;
const RETRY_MS = 2500;
const TICK_MS = 200;
const INTRO_MS = 5000;
// Thanh tiến độ ước theo thời gian: nhanh lúc đầu, chậm dần, chỉ đầy khi đã nối được
const PROGRESS_CAP = 95;
const PROGRESS_PACE_S = 18;
const FILL_MS = 350;
const GIVE_UP_S = 90;
const LEAVE_MS = 600;
const FLY_MS = 700;
const DEMO_WAIT_MS = 4000;
const SEEN_KEY = 'splitbill_intro_seen';
const WAIT_TEXT = 'Đang kết nối, vui lòng chờ trong giây lát';

const SVG_NS = 'http://www.w3.org/2000/svg';
const RECEIPT_PATH =
  'M36 28a6 6 0 0 1 6-6h44a6 6 0 0 1 6 6v73l-7-5-7 5-7-5-7 5-7-5-7 5-7-5-7 5z';
// x, y, rộng, cao, lớp màu
const LINES = [
  [46, 39, 36, 6, 'is-strong'],
  [46, 54, 24, 5, 'is-soft'],
  [46, 67, 34, 5, 'is-soft'],
  [46, 81, 18, 6, 'is-strong'],
];

let pending = null;

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function svg(tag, attrs = {}) {
  const node = document.createElementNS(SVG_NS, tag);
  Object.entries(attrs).forEach(([name, value]) => node.setAttribute(name, value));
  return node;
}

function introSeen() {
  try {
    return sessionStorage.getItem(SEEN_KEY) === '1';
  } catch {
    return false;
  }
}

function markIntroSeen() {
  try {
    sessionStorage.setItem(SEEN_KEY, '1');
  } catch {
    // Trình duyệt chặn lưu thì lần sau xem lại intro
  }
}

async function pingOnce() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PING_TIMEOUT_MS);
  try {
    const res = await fetch(PING_URL, {
      cache: 'no-store',
      credentials: 'same-origin',
      signal: controller.signal,
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

// Tờ hóa đơn cùng các dòng món, cắt theo vùng được chỉ định
function receiptPiece(clipId) {
  const group = svg('g', { 'clip-path': `url(#${clipId})` });
  group.append(svg('path', { d: RECEIPT_PATH, fill: '#fff' }));
  LINES.forEach(([x, y, width, height, tone], index) => {
    group.append(
      svg('rect', { class: `warmup-line ${tone} line-${index + 1}`, x, y, width, height, rx: height / 2 }),
    );
  });
  return group;
}

// Hình giống public/assets/logo.svg nhưng dựng rời để tách được hai nửa hóa đơn
function buildLogo() {
  const root = svg('svg', { class: 'warmup-logo', viewBox: '0 0 128 128', 'aria-hidden': 'true' });

  const defs = svg('defs');
  const gradient = svg('linearGradient', { id: 'warmup-bg', x1: '0', y1: '0', x2: '1', y2: '1' });
  [['0', '#1E6BFF'], ['0.55', '#105EF5'], ['1', '#0B47BD']].forEach(([offset, color]) => {
    gradient.append(svg('stop', { offset, 'stop-color': color }));
  });
  defs.append(gradient);
  [
    ['warmup-top', '0,0 128,0 128,39 0,81'],
    ['warmup-bottom', '0,89 128,47 128,128 0,128'],
    ['warmup-seam', '0,80.5 128,38.5 128,47.5 0,89.5'],
  ].forEach(([id, points]) => {
    const clip = svg('clipPath', { id });
    clip.append(svg('polygon', { points }));
    defs.append(clip);
  });

  const tile = svg('rect', { class: 'warmup-tile', width: '128', height: '128', rx: '30', fill: 'url(#warmup-bg)' });
  const slip = svg('g', { class: 'warmup-slip' });
  // Dải lấp khe giữa hai nửa để tờ giấy còn liền trước khi bị cắt
  const seam = receiptPiece('warmup-seam');
  seam.classList.add('warmup-seam');
  slip.append(seam);
  ['top', 'bottom'].forEach((side) => {
    const half = svg('g', { class: `warmup-half is-${side}` });
    const clipped = receiptPiece(`warmup-${side}`);
    half.append(clipped);
    slip.append(half);
  });

  const bits = svg('g', { class: 'warmup-bits' });
  [[34, 76], [48, 70], [66, 63], [82, 58], [96, 52]].forEach(([x, y], index) => {
    bits.append(svg('rect', { class: `warmup-bit bit-${index + 1}`, x, y, width: '4', height: '4', rx: '1' }));
  });

  const cut = svg('line', { class: 'warmup-cut', x1: '18', y1: '80', x2: '110', y2: '50', pathLength: '1' });

  root.append(defs, tile, slip, bits, cut);
  return root;
}

function mountOverlay({ intro, onRetry }) {
  const overlay = el('div', intro ? 'warmup-overlay is-intro' : 'warmup-overlay is-waiting');
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-label', 'SplitBill đang mở');

  const stage = el('div', 'warmup-stage');
  const brand = el('p', 'warmup-brand', 'SplitBill');
  const tagline = el('p', 'warmup-tagline', 'Chia hóa đơn nhanh gọn');
  const status = el('p', 'warmup-status', WAIT_TEXT);
  status.setAttribute('role', 'status');
  const retryBtn = el('button', 'warmup-retry', 'Thử kết nối lại');
  retryBtn.type = 'button';
  retryBtn.hidden = true;
  retryBtn.addEventListener('click', onRetry);

  const logo = buildLogo();
  const progress = el('div', 'warmup-progress');
  progress.setAttribute('role', 'progressbar');
  progress.setAttribute('aria-label', 'Tiến độ kết nối');
  progress.setAttribute('aria-valuemin', '0');
  progress.setAttribute('aria-valuemax', '100');
  progress.append(el('span', 'warmup-progress-bar'));
  const setProgress = (percent) => {
    progress.style.setProperty('--warmup-pct', String(percent / 100));
    progress.setAttribute('aria-valuenow', String(Math.round(percent)));
  };
  setProgress(0);

  stage.append(logo, brand, tagline, progress, status, retryBtn);
  overlay.append(stage);
  document.body.append(overlay);

  return {
    showWaiting() {
      overlay.classList.add('is-waiting');
    },
    setElapsed(seconds) {
      setProgress(PROGRESS_CAP * (1 - Math.exp(-seconds / PROGRESS_PACE_S)));
      const text = seconds >= GIVE_UP_S ? 'Máy chủ phản hồi lâu hơn dự kiến' : WAIT_TEXT;
      // Chỉ đổi khi khác để trình đọc màn hình không đọc lại mỗi giây
      if (status.textContent !== text) status.textContent = text;
      retryBtn.hidden = seconds < GIVE_UP_S;
    },
    // Chạy nốt thanh tiến độ trước khi vào app, chỉ khi người dùng đang nhìn thấy nó
    complete() {
      if (!overlay.classList.contains('is-waiting')) return Promise.resolve();
      setProgress(100);
      return new Promise((resolve) => setTimeout(resolve, FILL_MS));
    },
    leave({ fly }) {
      const root = document.documentElement;
      let target = null;
      if (fly) {
        // Giữ logo và tên trên thanh đầu trang trong lúc dữ liệu còn đang tải
        root.classList.add('intro-landed', 'is-logo-flying');
        target = document.querySelector('.topbar .brand-logo');
      }
      const to = target?.getBoundingClientRect();
      if (to?.width) {
        const from = logo.getBoundingClientRect();
        logo.style.setProperty('--fly-x', `${to.left + to.width / 2 - (from.left + from.width / 2)}px`);
        logo.style.setProperty('--fly-y', `${to.top + to.height / 2 - (from.top + from.height / 2)}px`);
        logo.style.setProperty('--fly-scale', String(to.width / from.width));
        overlay.classList.add('is-flying');
      } else {
        overlay.classList.add('is-leaving');
      }
      return new Promise((resolve) => {
        setTimeout(() => {
          overlay.remove();
          root.classList.remove('is-logo-flying');
          resolve();
        }, to?.width ? FLY_MS : LEAVE_MS);
      });
    },
  };
}

function runWarmup() {
  // Xem thử: ?warmup_demo=1 chạy intro rồi tự vào app, ?warmup_demo=wait đứng ở vòng chờ
  const demoMode = new URLSearchParams(window.location.search).get('warmup_demo');
  const demo = demoMode === '1' || demoMode === 'wait';
  const playIntro = demo || !introSeen();
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  return new Promise((resolve) => {
    let ui = null;
    let ready = false;
    let introDone = !playIntro;
    let finished = false;
    let graceTimer = null;
    let retryTimer = null;
    let tickTimer = null;
    let startedAt = Date.now();
    let attemptId = 0;

    // Vào app khi máy chủ đã sẵn sàng và intro (nếu có) đã chạy xong
    async function tryEnter() {
      if (finished || !ready || !introDone) return;
      finished = true;
      clearTimeout(graceTimer);
      clearTimeout(retryTimer);
      clearInterval(tickTimer);
      if (playIntro) markIntroSeen();
      if (ui) await ui.complete();
      if (ui) await ui.leave({ fly: playIntro && !reducedMotion });
      resolve();
    }

    function updateElapsed() {
      ui?.setElapsed((Date.now() - startedAt) / 1000);
    }

    function mount() {
      if (ui || finished) return;
      ui = mountOverlay({ intro: playIntro, onRetry: retry });
      updateElapsed();
      tickTimer = setInterval(updateElapsed, TICK_MS);
    }

    async function attempt(id) {
      const ok = await pingOnce();
      if (finished || id !== attemptId) return;
      if (ok) {
        ready = true;
        tryEnter();
        return;
      }
      if (!playIntro) mount();
      retryTimer = setTimeout(() => attempt(id), RETRY_MS);
    }

    function retry() {
      if (finished) return;
      clearTimeout(retryTimer);
      attemptId += 1;
      startedAt = Date.now();
      updateElapsed();
      if (!demo) attempt(attemptId);
    }

    if (playIntro) {
      mount();
      setTimeout(
        () => {
          introDone = true;
          if (ready) tryEnter();
          else ui.showWaiting();
        },
        reducedMotion ? 0 : INTRO_MS,
      );
    } else {
      graceTimer = setTimeout(mount, GRACE_MS);
    }

    if (demoMode === 'wait') return;

    if (demo) {
      setTimeout(() => {
        ready = true;
        tryEnter();
      }, INTRO_MS + DEMO_WAIT_MS);
      return;
    }

    attempt(attemptId);
  });
}

export function ensureServerReady() {
  if (!pending) pending = runWarmup();
  return pending;
}
