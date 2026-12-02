import { closingMessage, closingTitle, decisionQuestion, interventions, observations, stages, studentCase, timeQuestion } from './content.js';
import { alertBox, api, arrivedLate, escape, icon, normalizeNumber, number, setMode, stageHeading, subscribe } from './ui.js';

function responseForm(data, stage) {
  const time = stage.ballot === 'time';
  const heading = time ? 'كم ساعة تقضي؟' : stage.title;
  const intro = stageHeading(time ? 'الوقت الإداري' : 'القرار التربوي', heading, time ? timeQuestion : decisionQuestion);
  if (data.submitted) return intro + `<div class="response-state"><span class="icon-tile">${icon('check')}</span><h2>تم تسجيل إجابتك</h2><p>ستظهر المرحلة التالية هنا تلقائياً.</p></div>`;
  if (!data.votingOpen) {
    return intro + `<div class="response-state"><span class="icon-tile">${icon('lock')}</span><h2>المشاركة مغلقة الآن</h2><p>تابع شاشة العرض لمعرفة الخطوة التالية.</p></div>`;
  }
  return intro + `<form id="ballot-form" novalidate>
    ${time ? `
      <label class="field-label" for="hours">عدد الساعات في الأسبوع</label>
      <div class="number-field"><input type="text" inputmode="decimal" id="hours" name="hours" placeholder="٠" autocomplete="off" maxlength="12" aria-describedby="ballot-hint ballot-error" required><span>ساعة</span></div>
      <p class="field-hint" id="ballot-hint">أدخل رقماً من ٠ إلى ١٦٨. يمكنك استخدام الكسور العشرية.</p>`
    : `<fieldset class="choices"><legend class="sr-only">اختر تدخّلاً واحداً</legend>
      ${interventions.map((text, index) => `<label class="choice"><input type="radio" name="choice" value="${index}" required><span>${text}</span></label>`).join('')}
    </fieldset>`}
    <p class="form-error" id="ballot-error" role="alert"></p>
    <button class="button primary wide" type="submit">${icon('check')} إرسال الإجابة</button>
  </form>`;
}

function responseSummary(data) {
  if (data.stage === 'TIME_RESULTS') return stageHeading('الوقت الإداري', 'نتائج استطلاع الوقت', 'تابع شاشة العرض لمعرفة التوفير المحتمل.') +
    `<div class="join-result"><strong>${number(data.results.time.average)}</strong><span>متوسط الساعات الأسبوعية لكل مشارك</span></div>`;
  return stageHeading('القرار التربوي', 'نتائج التصويت', 'تظهر تفاصيل الخيارات على شاشة العرض.') +
    `<div class="join-result"><strong>${number(data.counts.initial)}</strong><span>صوت</span></div>`;
}

function content(data, stage) {
  if (stage.id === 'LOBBY') {
    return `<div class="join-welcome">
      <span class="icon-tile join-hero-icon">${icon('phone')}</span>
      ${stageHeading('ردهة الانتظار', 'أنت جاهز للمشاركة', 'تظهر الأسئلة هنا تلقائياً عندما يبدأ مقدّم العرض.')}
      <div class="join-wait"><i></i>بانتظار بدء الجلسة</div>
    </div>`;
  }
  if (stage.ballot) return responseForm(data, stage);
  if (stage.id === 'STUDENT_CASE') return stageHeading('القرار التربوي', 'حالة طالب', 'حالة تعليمية افتراضية') +
    `<p class="join-case">${studentCase}</p><p class="join-prompt">${decisionQuestion}</p>`;
  if (stage.id === 'DATA_REVEAL') return stageHeading('طالب وبيانات افتراضية', 'ماذا تغيّر في الشهر الرابع؟', 'تعرض شاشة العرض ستة أشهر من التحصيل والعادات اليومية والحضور.') +
    `<ul class="join-observations">${observations.map(entry => '<li><strong>الشهر ' + number(entry.month) + '</strong> ' + entry.text + '</li>').join('')}</ul>
    <p class="field-hint">التزامن بين المؤشرات يوجّه الأسئلة التربوية، ولا يثبت السببية.</p>`;
  if (stage.id === 'END') return '<div class="join-welcome">' + stageHeading(closingTitle, closingMessage) + '</div>';
  return responseSummary(data);
}

export function mountJoin(stageNode, connection) {
  let data;
  let connected = false;
  let signature;
  let draft = '';
  let draftKey;
  let pending = false;
  stageNode.innerHTML = '<div class="participant-card panel">' + stageHeading('واجهة المشاركة', 'جارٍ الانضمام إلى الجلسة') + '</div>';
  setMode('live', false);

  function renderNotice(error) {
    setMode(data?.mode ?? 'live', connected);
    connection.innerHTML = error ? alertBox(escape(error)) : !connected && data
      ? alertBox('انقطع الاتصال. جارٍ إعادة الاتصال.') : data?.mode === 'demo'
        ? alertBox('الجلسة في الوضع التجريبي وتعرض بيانات محاكاة.')
        : data?.paused ? alertBox('أوقف مقدّم العرض الجلسة مؤقتاً.') : '';
  }

  function render() {
    renderNotice();
    if (!data) return;
    if (draftKey !== data.session + data.stage) {
      draftKey = data.session + data.stage;
      draft = '';
    }
    const phase = stages.find(step => step.id === data.stage);
    const next = JSON.stringify([data.session, data.stage, data.mode, data.votingOpen, data.submitted, data.results]);
    if (next === signature) {
      const currentButton = stageNode.querySelector('#ballot-form button');
      if (currentButton) currentButton.disabled = pending || !connected;
      return;
    }
    const focusHeading = Boolean(signature && stageNode.contains(document.activeElement));
    signature = next;
    stageNode.dataset.phase = data.stage;
    stageNode.innerHTML = `<article class="participant-card panel stage-entry">${content(data, phase)}</article>
      ${data.stage === 'END' ? '' : `<p class="privacy-note">${icon('lock')} مشاركة مجهولة دون تسجيل أو معلومات شخصية</p>`}`;
    if (focusHeading) {
      const heading = stageNode.querySelector('h1');
      heading.tabIndex = -1;
      heading.focus();
    }
    const form = stageNode.querySelector('#ballot-form');
    if (!form) return;
    form.querySelector('button').disabled = pending || !connected;
    const hours = form.elements.hours;
    if (hours) hours.value = draft;
    else if (draft !== '') form.elements.choice.value = draft;
    form.addEventListener('input', () => {
      draft = hours ? hours.value : form.elements.choice.value;
      form.querySelector('.form-error').textContent = '';
      hours?.removeAttribute('aria-invalid');
    });
    form.addEventListener('submit', event => {
      event.preventDefault();
      submit(form, hours);
    });
  }

  async function submit(form, hours) {
    if (pending || !connected) return;
    const errorNode = form.querySelector('.form-error');
    let value;
    if (hours) {
      const input = normalizeNumber(hours.value);
      value = /^(?:\d+(?:\.\d+)?|\.\d+)$/.test(input) ? Number(input) : NaN;
      if (!Number.isFinite(value) || value < 0 || value > 168) {
        errorNode.textContent = 'أدخل عدداً صالحاً من ٠ إلى ١٦٨ ساعة.';
        hours.setAttribute('aria-invalid', 'true');
        hours.focus();
        return;
      }
    } else {
      const selected = form.elements.choice.value;
      if (selected === '') {
        errorNode.textContent = 'اختر تدخّلاً واحداً قبل الإرسال.';
        form.querySelector('input').focus();
        return;
      }
      value = Number(selected);
    }
    pending = true;
    form.querySelector('button').disabled = true;
    try {
      apply(await api('vote', { value, session: data.session, stage: data.stage }));
    } catch (error) {
      errorNode.textContent = error.status ? error.message : 'تعذّر إرسال الإجابة. أعد المحاولة عند عودة الاتصال.';
    } finally {
      pending = false;
      render();
    }
  }

  function apply(next) {
    if (arrivedLate(data, next)) return;
    data = next;
    render();
  }

  subscribe('join', {
    update: apply,
    connection(isConnected) {
      connected = isConnected;
      if (!data && !isConnected) stageNode.querySelector('h1').textContent = 'جارٍ إعادة الاتصال';
      render();
    },
    unauthorized(error) {
      renderNotice(error);
    },
  });
}
