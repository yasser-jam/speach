import { decisionQuestion, stages, studentCase, timeQuestion } from './content.js';
import { alertBox, api, arrivedLate, icon, normalizeNumber, number, setMode, stageHeading, subscribe } from './ui.js';

const nextPreviews = {
  TIME_POLL: timeQuestion,
  STUDENT_CASE: studentCase,
  INITIAL_VOTE: decisionQuestion,
};

function loginPage() {
  return `<article class="participant-card login-card panel stage-entry">
    <span class="icon-tile join-hero-icon">${icon('lock')}</span>
    ${stageHeading('لوحة المقدّم', 'إدارة الجلسة', 'سجّل دخولك للتحكم في مراحل العرض واستقبال الإجابات.')}
    <form id="login-form">
      <label class="field-label" for="password">كلمة مرور الإدارة</label>
      <input id="password" name="password" type="password" autocomplete="current-password" maxlength="512" required placeholder="كلمة المرور">
      <p class="form-error" role="alert"></p>
      <button class="button primary wide" type="submit">${icon('lock')} دخول</button>
    </form>
  </article>`;
}

function adminPage() {
  return `<section class="admin-page stage-entry">
    <div class="admin-heading">${stageHeading('لوحة المقدّم', 'إدارة الجلسة', 'تحكّم في العرض واستقبال الإجابات من مكان واحد.')}
      <div class="admin-links"><a href="/display" target="_blank" rel="noopener" class="button subtle">${icon('screen')} فتح شاشة العرض</a>
      <button type="button" class="button subtle" data-action="logout">تسجيل الخروج</button></div>
    </div>
    <p id="admin-error" class="form-error" role="alert"></p>
    <div class="admin-counts" aria-label="عدادات الجلسة">
      ${[['participants', 'المشاركون', 'people'], ['time', 'إجابات الوقت', 'clock'], ['initial', 'أصوات القرار التربوي', 'chart']]
        .map(([key, text, symbol]) => `<div class="panel admin-count"><span class="icon-tile">${icon(symbol)}</span><div><span>${text}</span><strong data-count="${key}">—</strong></div></div>`).join('')}
    </div>
    <div class="admin-grid">
      <section class="panel admin-control">
        <h2>مراحل العرض</h2>
        <div class="admin-current"><div><p class="eyebrow">المرحلة الحالية</p><h3 id="admin-stage">—</h3></div><span id="admin-voting" class="pill"></span></div>
        <div class="admin-actions">
          <button type="button" class="button primary" data-action="advance"></button>
          <button type="button" class="button subtle" data-action="pause"></button>
          <button type="button" class="button subtle" data-action="voting"></button>
        </div>
        <div class="next-stage"><span class="icon-tile">${icon('route')}</span><div><p class="eyebrow">المرحلة التالية</p><strong id="admin-next"></strong><p id="next-hint"></p><p id="next-preview" hidden></p></div></div>
        <details class="admin-flow"><summary>جميع مراحل التجربة</summary><ol id="stage-list">
          ${stages.map(step => '<li data-step="' + step.id + '">' + step.title + '</li>').join('')}
        </ol></details>
      </section>
      <aside class="admin-settings">
        <section class="panel admin-config">
          <h2>وضع الجلسة</h2>
          <div class="segmented" role="group" aria-label="وضع الجلسة">
            <button type="button" data-action="mode" data-value="live">مباشر</button>
            <button type="button" data-action="mode" data-value="demo">تجريبي</button>
          </div>
          <p id="mode-help" class="field-hint">بيانات الوضع التجريبي محاكاة مستقلة.</p>
        </section>
        <section class="panel admin-config">
          <h2>إسقاط توفير الوقت</h2>
          <form id="settings-form">
            <div class="settings-fields">
              <label>نسبة التوفير ٪<input type="text" name="savings" inputmode="numeric" maxlength="3" required></label>
              <label>أسابيع العمل سنوياً<input type="text" name="weeks" inputmode="numeric" maxlength="2" required></label>
            </div>
            <button type="submit" class="button subtle">حفظ الإعدادات</button>
            <p class="form-success" id="settings-applied" role="status"></p>
          </form>
        </section>
        <section class="panel admin-config reset-section">
          <button type="button" class="button danger" data-action="reset-dialog">${icon('refresh')} إعادة ضبط الجلسة</button>
        </section>
      </aside>
    </div>
    <dialog id="reset-dialog" class="panel">
      <h2>إعادة ضبط الجلسة؟</h2>
      <p>تعود الجلسة الحالية إلى ردهة الانتظار وتُحذف إجابات هذا الوضع.</p>
      <form method="dialog" class="admin-actions">
        <button class="button subtle" value="cancel" autofocus>إلغاء</button>
        <button class="button danger" value="reset">تأكيد إعادة الضبط</button>
      </form>
    </dialog>
  </section>`;
}

export function mountAdmin(stageNode, connection) {
  let data;
  let connected = false;
  let busy = false;
  let closeStream;
  let currentSettings;

  function showLogin() {
    closeStream?.();
    closeStream = undefined;
    data = undefined;
    connected = false;
    currentSettings = undefined;
    setMode('live', false);
    document.querySelector('#mode-label').hidden = true;
    connection.replaceChildren();
    stageNode.innerHTML = loginPage();
    const form = stageNode.querySelector('form');
    form.addEventListener('submit', async event => {
      event.preventDefault();
      const button = form.querySelector('button');
      const errorNode = form.querySelector('.form-error');
      button.disabled = true;
      errorNode.textContent = '';
      try {
        activate(await api('login', { password: form.elements.password.value }));
      } catch (error) {
        errorNode.textContent = error.status ? error.message : 'تعذّر تسجيل الدخول. تحقّق من الاتصال.';
      } finally {
        button.disabled = false;
      }
    });
  }

  function render() {
    if (!data) return;
    const index = stages.findIndex(step => step.id === data.stage);
    const current = stages[index];
    const next = stages[index + 1];
    const muted = busy || !connected;
    const live = data.mode === 'live';
    setMode(data.mode, connected);
    if (!connected) {
      if (!connection.firstElementChild) connection.innerHTML = alertBox('انقطع الاتصال. جارٍ إعادة الاتصال.');
    } else {
      connection.replaceChildren();
    }
    stageNode.dataset.phase = data.stage;
    for (const cell of stageNode.querySelectorAll('[data-count]')) {
      const value = cell.dataset.count === 'participants' ? data.participants : data.counts[cell.dataset.count];
      const nextValue = number(value);
      if (cell.textContent !== nextValue) cell.textContent = nextValue;
    }
    stageNode.querySelector('#admin-stage').textContent = current.title;
    const voting = stageNode.querySelector('#admin-voting');
    voting.className = 'pill ' + (data.votingOpen ? 'pill-open' : 'pill-muted');
    voting.textContent = data.paused ? 'متوقفة مؤقتاً' : !live ? 'بيانات محاكاة' : data.votingOpen ? 'المشاركة مفتوحة' : 'المشاركة مغلقة';
    stageNode.querySelector('#admin-next').textContent = next?.title || 'اكتملت جميع المراحل';
    stageNode.querySelector('#next-hint').textContent = next?.hint || '';
    const preview = stageNode.querySelector('#next-preview');
    preview.textContent = nextPreviews[next?.id] || '';
    preview.hidden = !preview.textContent;
    for (const item of stageNode.querySelectorAll('[data-step]')) {
      if (item.dataset.step === current.id) item.setAttribute('aria-current', 'step');
      else item.removeAttribute('aria-current');
    }

    const updateButton = (action, label, symbol, disabled) => {
      const node = stageNode.querySelector('[data-action="' + action + '"]');
      if (node.dataset.label !== label) {
        node.innerHTML = icon(symbol) + label;
        node.dataset.label = label;
      }
      node.disabled = muted || disabled;
    };
    updateButton('advance', current.id === 'LOBBY' ? 'بدء الجلسة' : 'المرحلة التالية', 'play', data.paused || !next);
    updateButton('pause', data.paused ? 'استئناف الجلسة' : 'إيقاف مؤقت', data.paused ? 'play' : 'pause', !next || current.id === 'LOBBY');
    updateButton('voting', data.acceptingOnResume ? 'إغلاق المشاركة' : 'فتح المشاركة', 'lock', !live || !current.ballot || data.paused);
    stageNode.querySelector('[data-action="reset-dialog"]').disabled = muted;
    stageNode.querySelector('[data-action="logout"]').disabled = busy;
    for (const button of stageNode.querySelectorAll('[data-action="mode"]')) {
      button.disabled = muted;
      button.setAttribute('aria-pressed', String(data.mode === button.dataset.value));
    }

    const form = stageNode.querySelector('#settings-form');
    const config = JSON.stringify(data.settings);
    if (config !== currentSettings) {
      currentSettings = config;
      form.elements.savings.value = data.settings.savings;
      form.elements.weeks.value = data.settings.weeks;
    }
    form.querySelector('button').disabled = muted;
  }

  function apply(next) {
    if (arrivedLate(data, next)) return;
    data = next;
    render();
  }

  function activate(initial) {
    document.querySelector('#mode-label').hidden = false;
    stageNode.innerHTML = adminPage();
    const reset = stageNode.querySelector('#reset-dialog');
    reset.addEventListener('close', () => {
      if (reset.returnValue === 'reset') command('reset');
      reset.returnValue = '';
    });
    apply(initial);
    closeStream = subscribe('admin', {
      update: apply,
      connection(isConnected) {
        connected = isConnected;
        render();
      },
      unauthorized: showLogin,
    });
  }

  async function command(action, value) {
    if (busy) return;
    const errorNode = stageNode.querySelector('#admin-error');
    const applied = stageNode.querySelector('#settings-applied');
    errorNode.textContent = '';
    applied.textContent = '';
    busy = true;
    render();
    try {
      if (action === 'logout') {
        await api('logout', {});
        showLogin();
      } else {
        const next = await api('admin', { action, value, revision: data.revision });
        apply(next);
        if (action === 'settings') applied.textContent = 'تم حفظ الإعدادات.';
      }
    } catch (error) {
      if (error.status === 401) showLogin();
      else {
        errorNode.textContent = error.status ? error.message : 'تعذّر تنفيذ الأمر. تحقّق من الاتصال.';
        if (error.status === 409) api('state?role=admin').then(apply).catch(() => {});
      }
    } finally {
      busy = false;
      render();
    }
  }

  stageNode.addEventListener('click', event => {
    const button = event.target.closest('[data-action]');
    if (!button || !data) return;
    const actions = {
      advance: data.stage === 'LOBBY' ? 'start' : 'advance',
      pause: data.paused ? 'resume' : 'pause',
      voting: data.acceptingOnResume ? 'close' : 'open',
    };
    const action = button.dataset.action;
    if (action === 'reset-dialog') stageNode.querySelector('#reset-dialog').showModal();
    else command(actions[action] ?? action, button.dataset.value);
  });

  stageNode.addEventListener('submit', event => {
    const form = event.target;
    if (form.id !== 'settings-form') return;
    event.preventDefault();
    const value = Object.fromEntries(['savings', 'weeks'].map(key => {
      const normalized = normalizeNumber(form.elements[key].value);
      return [key, /^\d+$/.test(normalized) ? Number(normalized) : null];
    }));
    command('settings', value);
  });

  setMode('live', false);
  stageNode.innerHTML = '<div class="participant-card panel">' + stageHeading('لوحة المقدّم', 'جارٍ التحقق من الجلسة') + '</div>';
  api('state?role=admin').then(activate).catch(showLogin);
}
