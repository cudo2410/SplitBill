const PING_URL = '/api/ping';
const PING_TIMEOUT_MS = 8000;
const GRACE_MS = 2200;
const RETRY_MS = 2500;
const TICK_MS = 1000;
const TIP_ROTATE_MS = 6000;
const STEP2_AT_S = 10;
const GIVE_UP_S = 90;
const DONE_BEAT_MS = 300;
const LEAVE_MS = 400;
const NEXT_QUESTION_MS = 700;
const DEMO_READY_MS = 4000;
const DEMO_POLL_MS = 500;

const STEPS = ['Đánh thức máy chủ', 'Kiểm tra kết nối', 'Chuẩn bị dữ liệu'];

const TIPS = [
  'Dùng nút Quét hóa đơn để tự động đọc danh sách món từ ảnh bill',
  'Thêm dòng Người thanh toán để tự động gom tổng từng cụm chi tiêu phía trên',
  'Nhấn vào tên thành viên ở bảng Thống kê để xem chi tiết từng món đã dùng',
  'Nhập Đơn giá âm (VD: -1.800) để trừ giảm giá hoặc khuyến mãi trực tiếp',
  'Bấm Thực hiện ở Gợi ý chuyển khoản để mở mã VietQR với số tiền chính xác',
  'Nhấn Ctrl+Z trong lúc chỉnh sửa cuộc vui để hoàn tác thao tác vừa rồi',
];

let pending = null;

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function formatMoney(n) {
  return `${String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.')}đ`;
}

function randInt(min, max) {
  return min + Math.floor(Math.random() * (max - min + 1));
}

function pick(arr) {
  return arr[randInt(0, arr.length - 1)];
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

function makeQuestion() {
  const kind = randInt(0, 2);
  let text;
  let answer;
  if (kind === 0) {
    const people = pick([2, 3, 4, 5, 6]);
    const each = randInt(5, 60) * 1000;
    const total = each * people;
    text = `Hóa đơn ${formatMoney(total)} chia đều ${people} người?`;
    answer = each;
  } else if (kind === 1) {
    const bill = randInt(5, 50) * 10000;
    const pct = pick([10, 20, 30, 50]);
    text = `Bill ${formatMoney(bill)} giảm ${pct}% còn bao nhiêu?`;
    answer = (bill * (100 - pct)) / 100;
  } else {
    const a = randInt(10, 80) * 1000;
    let b = randInt(10, 80) * 1000;
    if ((a + b) % 2000 !== 0) b += 1000;
    text = `Mua 2 món ${formatMoney(a)} + ${formatMoney(b)} chia 2?`;
    answer = (a + b) / 2;
  }

  const step = Math.max(1000, Math.round(answer / 10 / 1000) * 1000);
  const options = new Set([answer]);
  let guard = 0;
  while (options.size < 3 && guard++ < 50) {
    const delta = pick([-3, -2, -1, 1, 2, 3]) * step;
    const v = answer + delta;
    if (v > 0) options.add(v);
  }
  let fill = 1;
  while (options.size < 3) options.add(answer + fill++ * step);

  const list = [...options].sort(() => Math.random() - 0.5);
  return { text, answer, options: list };
}

function buildGame() {
  const wrap = el('div', 'warmup-actions');
  const toggle = el('button', 'warmup-btn warmup-game-toggle', 'Thử tài chia nhẩm trong lúc chờ');
  toggle.type = 'button';
  toggle.setAttribute('aria-expanded', 'false');

  const panel = el('div', 'warmup-game-panel');
  panel.hidden = true;

  const top = el('div', 'warmup-game-top');
  const streakBadge = el('span', 'warmup-streak', 'Chuỗi đúng: 0');
  top.appendChild(streakBadge);

  const question = el('p', 'warmup-question');
  const choices = el('div', 'warmup-choices');
  const feedback = el('p', 'warmup-feedback');
  feedback.setAttribute('aria-live', 'polite');
  panel.append(top, question, choices, feedback);

  let streak = 0;
  let nextTimer = null;
  let current = null;

  function load() {
    current = makeQuestion();
    question.textContent = current.text;
    feedback.textContent = '';
    feedback.className = 'warmup-feedback';
    choices.replaceChildren();
    for (const opt of current.options) {
      const btn = el('button', 'warmup-choice-btn', formatMoney(opt));
      btn.type = 'button';
      btn.addEventListener('click', () => onAnswer(btn, opt));
      choices.appendChild(btn);
    }
  }

  function onAnswer(btn, value) {
    if (nextTimer) return;
    const ok = value === current.answer;
    if (!ok) {
      btn.disabled = true;
      btn.classList.add('is-wrong');
      streak = 0;
      streakBadge.textContent = `Chuỗi đúng: ${streak}`;
      feedback.textContent = 'Chưa đúng - thử chọn lại';
      feedback.className = 'warmup-feedback is-wrong';
      return;
    }
    for (const b of choices.children) b.disabled = true;
    btn.classList.add('is-correct');
    streak += 1;
    streakBadge.textContent = `Chuỗi đúng: ${streak}`;
    feedback.textContent = 'Chính xác';
    feedback.className = 'warmup-feedback is-correct';
    nextTimer = setTimeout(() => {
      nextTimer = null;
      load();
    }, NEXT_QUESTION_MS);
  }

  toggle.addEventListener('click', () => {
    const open = panel.hidden;
    panel.hidden = !open;
    toggle.textContent = open ? 'Ẩn trò chơi' : 'Thử tài chia nhẩm trong lúc chờ';
    toggle.setAttribute('aria-expanded', String(open));
    if (open && !current) load();
  });

  wrap.append(toggle, panel);
  return { node: wrap, isOpen: () => !panel.hidden, dispose: () => clearTimeout(nextTimer) };
}

function mountOverlay({ demo, onSkip, onRetry }) {
  const overlay = el('div', 'warmup-overlay');
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-live', 'polite');
  overlay.setAttribute('aria-label', 'Đang đánh thức máy chủ');

  const card = el('div', 'warmup-card');

  const head = el('div', 'warmup-head');
  const logo = el('img', 'warmup-logo');
  logo.src = '/assets/logo.svg';
  logo.alt = 'SplitBill';
  logo.width = 48;
  logo.height = 48;
  const title = el('h2', 'warmup-title', 'Đang đánh thức máy chủ');
  const elapsed = el('p', 'warmup-elapsed', '0s');
  const note = el(
    'p',
    'warmup-note',
    'Máy chủ đang khởi động sau thời gian nghỉ, thường mất 25-50 giây'
  );
  head.append(logo, title, elapsed, note);

  const stepList = el('ol', 'warmup-steps');
  const stepNodes = STEPS.map((label, i) => {
    const li = el('li', 'warmup-step');
    li.append(el('span', 'warmup-step-dot', String(i + 1)), el('span', 'warmup-step-label', label));
    stepList.appendChild(li);
    return li;
  });

  const progress = el('div', 'warmup-progress');
  progress.setAttribute('role', 'progressbar');
  progress.setAttribute('aria-valuemin', '0');
  progress.setAttribute('aria-valuemax', '100');
  const bar = el('div', 'warmup-progress-bar');
  progress.appendChild(bar);

  const timeout = el('div', 'warmup-timeout');
  timeout.hidden = true;
  timeout.appendChild(
    el(
      'p',
      'warmup-note',
      'Máy chủ phản hồi lâu hơn dự kiến. Bạn có thể thử kết nối lại hoặc chờ thêm một chút'
    )
  );
  const retryBtn = el('button', 'warmup-btn warmup-btn-primary', 'Thử kết nối lại');
  retryBtn.type = 'button';
  retryBtn.addEventListener('click', onRetry);
  timeout.appendChild(retryBtn);

  const readyBanner = el('div', 'warmup-ready-banner');
  readyBanner.hidden = true;
  const readyText = el('p', 'warmup-ready-text', 'Máy chủ đã kết nối sẵn sàng');
  const enterBtn = el('button', 'warmup-btn warmup-btn-primary', 'Tạo cuộc vui ngay');
  enterBtn.type = 'button';
  readyBanner.append(readyText, enterBtn);

  const tipCard = el('div', 'warmup-tip-card');
  tipCard.append(el('span', 'warmup-tip-label', 'Mẹo nhỏ'));
  let tipText = el('span', 'warmup-tip-text', TIPS[0]);
  tipCard.appendChild(tipText);

  const game = buildGame();

  card.append(head, stepList, progress, timeout, readyBanner, tipCard, game.node);

  if (demo) {
    const skip = el('button', 'warmup-btn warmup-btn-ghost', 'Vào trang ngay');
    skip.type = 'button';
    skip.addEventListener('click', onSkip);
    card.appendChild(skip);
  }

  overlay.appendChild(card);
  document.body.appendChild(overlay);

  let tipIndex = 0;
  const tipTimer = setInterval(() => {
    tipIndex = (tipIndex + 1) % TIPS.length;
    const fresh = el('span', 'warmup-tip-text', TIPS[tipIndex]);
    tipText.replaceWith(fresh);
    tipText = fresh;
  }, TIP_ROTATE_MS);

  function setPct(pct) {
    progress.style.setProperty('--warmup-pct', `${pct}%`);
    progress.setAttribute('aria-valuenow', String(Math.round(pct)));
  }
  setPct(3);

  const ui = {
    setElapsed(s) {
      elapsed.textContent = `${s}s`;
    },
    setStage(stage) {
      // stage: 1, 2 or 3 (3 = everything done)
      stepNodes.forEach((n, i) => {
        n.classList.toggle('is-done', i + 1 < stage || stage === 3);
        n.classList.toggle('is-active', i + 1 === stage && stage !== 3);
      });
    },
    setPct,
    showTimeout(show) {
      timeout.hidden = !show;
    },
    isGameOpen: () => game.isOpen(),
    showReady(onEnter) {
      title.textContent = 'Máy chủ đã sẵn sàng';
      note.hidden = true;
      timeout.hidden = true;
      readyBanner.hidden = false;
      logo.classList.add('is-ready');
      enterBtn.addEventListener('click', onEnter, { once: true });
    },
    leave() {
      return new Promise((resolve) => {
        overlay.classList.add('is-leaving');
        setTimeout(resolve, LEAVE_MS);
      });
    },
    destroy() {
      clearInterval(tipTimer);
      game.dispose();
      overlay.remove();
    },
  };
  ui.setStage(1);
  return ui;
}

function runWarmup() {
  const demo = new URLSearchParams(window.location.search).get('warmup_demo') === '1';

  return new Promise((resolve) => {
    let ui = null;
    let finished = false;
    let graceTimer = null;
    let retryTimer = null;
    let tickTimer = null;
    let startedAt = Date.now();
    let attemptId = 0;

    let demoReadyTimer = null;
    let entered = false;

    function clearTimers() {
      clearTimeout(graceTimer);
      clearTimeout(retryTimer);
      clearInterval(tickTimer);
      clearTimeout(demoReadyTimer);
      graceTimer = retryTimer = tickTimer = demoReadyTimer = null;
    }

    async function enterApp() {
      if (entered) return;
      entered = true;
      await ui.leave();
      ui.destroy();
      resolve();
    }

    function checkDemoReady() {
      if (finished || !ui) return;
      if (!ui.isGameOpen()) {
        demoReadyTimer = setTimeout(checkDemoReady, DEMO_POLL_MS);
        return;
      }
      clearTimers();
      ui.setStage(3);
      ui.setPct(100);
      ui.showReady(skip);
    }

    function skip() {
      if (finished) return;
      finished = true;
      clearTimers();
      if (ui) ui.destroy();
      resolve();
    }

    async function succeed() {
      if (finished) return;
      finished = true;
      clearTimers();
      if (!ui) {
        resolve();
        return;
      }
      ui.setStage(3);
      ui.setPct(100);
      ui.showTimeout(false);
      if (!ui.isGameOpen()) {
        await new Promise((r) => setTimeout(r, DONE_BEAT_MS));
        await enterApp();
        return;
      }
      ui.showReady(enterApp);
    }

    function elapsedSeconds() {
      return Math.floor((Date.now() - startedAt) / 1000);
    }

    function updateProgressUi() {
      if (!ui) return;
      const s = elapsedSeconds();
      ui.setElapsed(s);
      ui.setStage(s < STEP2_AT_S ? 1 : 2);
      // Ease towards 90% over ~50s, never reaching 100% before success
      ui.setPct(Math.min(90, 3 + (s / 50) * 87));
      ui.showTimeout(s >= GIVE_UP_S);
    }

    function mount() {
      if (ui || finished) return;
      ui = mountOverlay({ demo, onSkip: skip, onRetry: retry });
      updateProgressUi();
      tickTimer = setInterval(updateProgressUi, TICK_MS);
    }

    async function attempt(id) {
      const ok = await pingOnce();
      if (finished || id !== attemptId) return;
      if (ok) {
        succeed();
        return;
      }
      mount();
      retryTimer = setTimeout(() => attempt(id), RETRY_MS);
    }

    function retry() {
      if (finished) return;
      clearTimeout(retryTimer);
      attemptId += 1;
      startedAt = Date.now();
      updateProgressUi();
      attempt(attemptId);
    }

    if (demo) {
      mount();
      demoReadyTimer = setTimeout(checkDemoReady, DEMO_READY_MS);
      return;
    }

    graceTimer = setTimeout(mount, GRACE_MS);
    attempt(attemptId);
  });
}

export function ensureServerReady() {
  if (!pending) pending = runWarmup();
  return pending;
}
