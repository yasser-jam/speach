import {
  closingMessage, closingTitle, decisionQuestion, defaultSettings, demoPeople, demoSummary, interventions, observations, stages,
  studentCase, studentData, timeQuestion, visibleResults,
} from './content.js';
import { alertBox, api, escape, icon, metric, number, percent, setMode, stageHeading, subscribe } from './ui.js';

const route = [
  { group: 'join', label: 'الانضمام', description: 'امسح الرمز وشارك بهاتفك', icon: 'qr' },
  { group: 'time', label: 'الوقت الإداري', description: 'نقيس الوقت وفرص توفيره', icon: 'clock' },
  { group: 'case', label: 'القرار التربوي', description: 'نصوّت ثم نستعرض بيانات الطالب', icon: 'chart' },
];

function journey(group, lobby = false) {
  return `<section class="journey ${lobby ? '' : 'journey-small'}" aria-label="مسار التجربة">
    ${lobby ? '<h2>' + icon('route') + 'مسار التجربة</h2>' : ''}
    <ol>${route.map(step => `<li class="${step.group === group ? 'journey-active' : ''}" ${step.group === group ? 'aria-current="step"' : ''}>
      <span class="icon-tile">${icon(step.icon)}</span><div><strong>${step.label}</strong>${lobby ? '<span>' + step.description + '</span>' : ''}</div>
    </li>`).join('')}</ol>
  </section>`;
}

function lobbyPage(data, link, offline) {
  const shortLink = escape(link.replace(/^https?:\/\//, ''));
  return `<section class="lobby-grid stage-entry">
    <article class="lobby-hero">
      <div class="hero-copy">
        <p class="pill hero-pill"><i></i> ردهة الانتظار</p>
        <h1>التقانة في<br><span>إدارة التعليم</span></h1>
        <p class="hero-description">تجربة تفاعلية حول دور التقانة في إدارة المؤسسات التعليمية والشرعية.</p>
        <div class="hero-facts"><span>${icon('clock')} ٢–٣ دقائق</span><span>${icon('phone')} شارك عبر هاتفك</span></div>
      </div>
    </article>
    <aside class="lobby-aside" aria-label="الانضمام إلى الجلسة">
      <div class="join-card panel">
        <header><span class="icon-tile">${icon(offline ? 'lab' : 'qr')}</span><div>
          <h2>${offline ? 'معاينة التجربة' : 'انضم إلى التجربة'}</h2>
          <p>${offline ? 'عرض محلي ببيانات محاكاة' : 'امسح الرمز بكاميرا هاتفك'}</p>
        </div></header>
        ${offline ? '<div class="demo-emblem">' + icon('screen') + '</div>' : `
          <a class="qr-tile" id="join-code-link" href="${escape(link)}"><img src="/api/qr.svg" width="172" height="172" alt="رمز الاستجابة السريعة لصفحة المشاركة"></a>
          <a class="join-address" id="join-link" href="${escape(link)}">${icon('link')}<bdi dir="ltr">${shortLink}</bdi></a>`}
      </div>
      <div class="connected-card panel"><div><span class="icon-tile">${icon('people')}</span><span>${data.mode === 'live' ? 'المشاركون المتصلون' : 'مشاركون في المحاكاة'}</span></div><strong data-live="participants" aria-live="polite">${number(data.participants)}</strong></div>
    </aside>
  </section>${journey('join', true)}`;
}

function countPill(key, count) {
  return '<span class="pill response-count">' + icon('people') + '<strong data-live="' + key + '">' + number(count) + '</strong> إجابة</span>';
}

function timePoll(data) {
  return `<article class="question-board panel stage-entry">
    ${stageHeading('الوقت الإداري', timeQuestion, 'أدخل تقديرك الأسبوعي من هاتفك.')}
    <div class="question-foot"><span class="pill vote-state" data-voting></span>${countPill('time', data.counts.time)}</div>
  </article>`;
}

function timeResults(data) {
  const stats = data.results.time;
  return `<section class="stage-entry">
    ${stageHeading('الوقت الإداري', 'أين يذهب وقتنا؟', 'تقديرات الجمهور للوقت الذي يقضونه في الأعمال الإدارية الروتينية أسبوعياً.')}
    <div class="metrics time-metrics">
      ${metric('عدد الإجابات', number(data.counts.time), 'مشارك', 'people')}
      ${metric('متوسط الوقت الأسبوعي', number(stats.average), 'ساعة لكل مشارك', 'clock')}
      ${metric('إجمالي الوقت الأسبوعي', number(stats.total), 'ساعة لجميع المشاركين', 'chart')}
    </div>
    <div class="savings-panel panel">
      <div class="savings-intro"><span class="icon-tile">${icon('trend')}</span><div><h2>كم ساعة يمكن توفيرها؟</h2><p>إسقاط توضيحي بافتراض توفير ${percent(data.settings.savings)} على مدى ${number(data.settings.weeks)} أسبوع عمل.</p></div></div>
      <div class="savings-number"><strong>${number(stats.weeklySaved)}</strong><span>ساعة موفّرة أسبوعياً</span></div>
      <div class="savings-number"><strong>${number(stats.annualSaved)}</strong><span>ساعة موفّرة سنوياً</span></div>
    </div>
  </section>`;
}

function casePage() {
  return `<article class="question-board panel stage-entry case-board">
    ${stageHeading('القرار التربوي', 'حالة طالب', '')}
    <span class="pill fictional-pill">${icon('file')} حالة تعليمية افتراضية</span>
    <p class="case-quote">${studentCase}</p>
    <p class="case-prompt">${decisionQuestion}</p>
  </article>`;
}

function votePage(data) {
  return `<section class="stage-entry">
    <div class="with-count">
      ${stageHeading('التصويت', decisionQuestion, 'اختر تدخّلاً واحداً من هاتفك.')}
      <div class="vote-summary">${countPill('initial', data.counts.initial)}<span class="pill vote-state" data-voting></span></div>
    </div>
    <ol class="option-display">${interventions.map((text, index) => `<li><span>${number(index + 1)}</span>${text}</li>`).join('')}</ol>
  </section>`;
}

function distribution(votes, total, label) {
  const share = total ? votes / total * 100 : 0;
  return `<div class="bar-line">
    <progress max="100" value="${share}" aria-label="${label}">${percent(share)}</progress>
    <span><strong>${percent(share)}</strong><small>${number(votes)} صوت</small></span>
  </div>`;
}

function votingResults(data) {
  return `<section class="stage-entry">
    ${stageHeading('القرار التربوي', 'خيارات الجمهور قبل عرض البيانات')}
    <div class="panel results-panel">
      <div class="result-legend">
        <span><i class="legend-purple"></i>نتائج التصويت · ${number(data.counts.initial)} صوت</span>
      </div>
      <ol class="result-list">${interventions.map((text, index) => `<li><h2>${text}</h2>
        ${distribution(data.results.initial[index], data.counts.initial, text)}</li>`).join('')}</ol>
    </div>
  </section>`;
}

const chartSpecs = [
  { title: 'التحصيل الدراسي', unit: 'النسبة المئوية', keys: ['grade'], labels: ['التحصيل'], range: [60, 100], ticks: [60, 80, 100], colors: ['#5fe0c5'], icon: 'book' },
  { title: 'الهاتف والنوم', unit: 'ساعات يومياً', keys: ['phone', 'sleep'], labels: ['الهاتف', 'النوم'], range: [0, 10], ticks: [0, 5, 10], colors: ['#5fe0c5', '#a8aff3'], icon: 'moon' },
  { title: 'الغياب والتأخر', unit: 'الأيام والمرات شهرياً', keys: ['absence', 'late'], labels: ['أيام الغياب', 'مرات التأخر'], range: [0, 10], ticks: [0, 5, 10], colors: ['#5fe0c5', '#a8aff3'], icon: 'calendar' },
];

function timelineChart(spec) {
  const [min, max] = spec.range;
  const x = index => 40 + index * 49;
  const y = value => 99 - ((value - min) / (max - min)) * 79;
  const lines = spec.keys.map((key, index) => {
    const points = studentData.map((record, month) => [x(month), y(record[key])]);
    return `<polyline points="${points.map(point => point.join(',')).join(' ')}" fill="none" stroke="${spec.colors[index]}" stroke-width="2.7" stroke-linejoin="round" stroke-linecap="round"/>
      ${points.map(([cx, cy]) => `<circle cx="${cx}" cy="${cy}" r="3.1" fill="${spec.colors[index]}"/>`).join('')}`;
  }).join('');
  return `<article class="panel chart-card">
    <header><span class="icon-tile">${icon(spec.icon)}</span><div><h2>${spec.title}</h2><p>${spec.unit}</p></div></header>
    <svg class="timeline" viewBox="0 0 310 126" role="img" aria-label="${spec.title} من الشهر الأول إلى السادس. الشهر الرابع مظلّل." direction="ltr">
      <rect x="${x(3) - 13}" y="10" width="26" height="94" rx="5" class="month-highlight"/>
      ${spec.ticks.map(value => `<path d="M37 ${y(value)}H297" class="grid-line"/><text x="31" y="${y(value) + 4}" text-anchor="end">${number(value)}</text>`).join('')}
      <line x1="${x(3)}" x2="${x(3)}" y1="10" y2="104" class="turn-line"/>
      ${lines}
      ${studentData.map((month, index) => `<text x="${x(index)}" y="121" text-anchor="middle" class="${index === 3 ? 'turn-text' : ''}">${number(month.month)}</text>`).join('')}
    </svg>
    <div class="chart-legend">${spec.labels.map((label, index) => `<span><i class="${index ? 'legend-purple' : 'legend-teal'}"></i>${label}</span>`).join('')}</div>
  </article>`;
}

function studentDashboard() {
  return `<section class="stage-entry student-dashboard">
    <div class="with-count">${stageHeading('ملف المتابعة التربوية', 'لوحة متابعة الطالب', 'ستة أشهر من التحصيل والعادات اليومية والحضور.')}
      <span class="pill fictional-pill">${icon('file')} طالب وبيانات افتراضية</span>
    </div>
    <div class="dashboard-charts">${chartSpecs.map(timelineChart).join('')}</div>
    <div class="observations">
      ${observations.map(entry => `<article class="panel ${entry.month === 4 ? 'observation-turn' : ''}"><h2>${icon('calendar')} الشهر ${number(entry.month)}${entry.month === 4 ? '<span>بداية التغيّر</span>' : ''}</h2><p>${entry.text}</p></article>`).join('')}
    </div>
    <div class="dashboard-note">${icon('info')} <span>بدأت المؤشرات تتغيّر معاً في الشهر الرابع. تزامنها يوجّه الأسئلة التربوية، ولا يثبت السببية.</span></div>
    <details class="data-details"><summary>البيانات الشهرية بالتفصيل</summary><div class="table-wrap">
      <table><caption class="sr-only">بيانات الطالب الافتراضي خلال ستة أشهر</caption><thead><tr><th scope="col">الشهر</th><th scope="col">التحصيل</th><th scope="col">الهاتف (ساعة/يوم)</th><th scope="col">النوم (ساعة/يوم)</th><th scope="col">أيام الغياب</th><th scope="col">مرات التأخر</th></tr></thead>
      <tbody>${studentData.map(m => `<tr class="${m.month === 4 ? 'row-turn' : ''}"><th scope="row">${number(m.month)}</th><td>${percent(m.grade)}</td><td>${number(m.phone)}</td><td>${number(m.sleep)}</td><td>${number(m.absence)}</td><td>${number(m.late)}</td></tr>`).join('')}</tbody></table>
    </div></details>
  </section>`;
}

function closingPage() {
  return `<article class="question-board panel stage-entry closing-board">
    ${stageHeading(closingTitle, closingMessage)}
  </article>`;
}

const pages = {
  TIME_POLL: timePoll, TIME_RESULTS: timeResults, STUDENT_CASE: casePage,
  INITIAL_VOTE: votePage, INITIAL_RESULTS: votingResults, DATA_REVEAL: studentDashboard, END: closingPage,
};

export function mountDisplay(stage, connection) {
  let link = location.origin + '/join';
  let live;
  const standby = 'standby' in document.documentElement.dataset;
  let connected = !standby && !new URLSearchParams(location.search).has('demo');
  let offline = connected ? null : { index: 0, settings: defaultSettings };
  let key;
  const initial = { stage: 'LOBBY', mode: 'live', participants: 0, counts: {}, results: {}, settings: defaultSettings };
  const full = document.querySelector('#fullscreen');

  full.addEventListener('click', async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      full.lastElementChild.textContent = 'استخدم وضع المتصفح ملء الشاشة';
      full.setAttribute('aria-label', full.lastElementChild.textContent);
    }
  });
  document.addEventListener('fullscreenchange', () => {
    const active = Boolean(document.fullscreenElement);
    const label = active ? 'إنهاء ملء الشاشة' : 'ملء الشاشة';
    full.innerHTML = icon(active ? 'collapse' : 'expand') + '<span>' + label + '</span>';
    full.setAttribute('aria-label', label);
    full.setAttribute('aria-pressed', String(active));
  });

  function setConnection() {
    const indicator = offline ? 'offline' : live?.mode ?? 'live';
    setMode(indicator, connected);
    if (offline) {
      connection.innerHTML = `<div class="notice demo-toolbar"><span>${icon('lab')} بيانات محاكاة · التحكم على هذه الشاشة</span><div>
        <button class="button subtle" data-demo="-1" ${offline.index === 0 ? 'disabled' : ''}>السابق</button>
        <button class="button primary" data-demo="1" ${offline.index === stages.length - 1 ? 'disabled' : ''}>التالي</button>
        ${standby ? '' : '<button class="button subtle" data-demo="exit">العرض المباشر</button>'}
      </div></div>`;
    } else if (!connected) {
      connection.innerHTML = alertBox('انقطع الاتصال بالخادم. جارٍ إعادة الاتصال.', '<button class="button subtle" data-demo="enter">تشغيل العرض الاحتياطي</button>');
    } else if (live?.paused) {
      connection.innerHTML = alertBox('الجلسة متوقفة مؤقتاً.');
    } else {
      connection.replaceChildren();
    }
  }

  function render() {
    let data = live || initial;
    if (offline) {
      const current = stages[offline.index].id;
      const summary = demoSummary(offline.settings);
      data = { ...initial, stage: current, mode: 'offline', participants: demoPeople, counts: summary.counts, settings: offline.settings, results: visibleResults(summary, current) };
    }
    const group = stages.find(step => step.id === data.stage).group;
    const signature = JSON.stringify([data.stage, data.mode, data.stage === 'LOBBY' ? link : '', data.settings, data.results]);
    if (signature !== key) {
      key = signature;
      stage.dataset.phase = data.stage;
      stage.innerHTML = data.stage === 'LOBBY' ? lobbyPage(data, link, Boolean(offline)) :
        '<div class="stage-area">' + pages[data.stage](data) + (group ? journey(group) : '') + '</div>';
    }
    for (const item of stage.querySelectorAll('[data-live]')) {
      const count = item.dataset.live === 'participants' ? data.participants : data.counts[item.dataset.live];
      const next = number(count);
      if (item.textContent !== next) item.textContent = next;
    }
    const voting = stage.querySelector('[data-voting]');
    if (voting) {
      const label = data.mode !== 'live' ? 'محاكاة التصويت' : data.votingOpen ? 'المشاركة مفتوحة' : 'المشاركة مغلقة';
      if (voting.textContent !== label) voting.textContent = label;
    }
  }

  let closeStream;
  function connect() {
    if (closeStream) return;
    closeStream = subscribe('display', {
      update(data) {
        const showNotice = data.mode !== live?.mode || data.paused !== live?.paused;
        live = data;
        if (!offline && showNotice) setConnection();
        if (!offline) render();
      },
      connection(isConnected) {
        if (connected === isConnected) return;
        connected = isConnected;
        if (!offline) setConnection();
      },
    });
    api('join-link').then(({ url }) => {
      link = url;
      if (!offline) render();
    }).catch(() => {});
  }

  function operate(command) {
    if (command === 'enter') {
      offline = { index: Math.max(0, stages.findIndex(step => step.id === live?.stage)), settings: live?.settings || defaultSettings };
    } else if (command === 'exit') {
      if (new URLSearchParams(location.search).has('demo')) history.replaceState(null, '', location.pathname);
      offline = null;
      connect();
    } else if (offline) {
      offline.index = Math.min(stages.length - 1, Math.max(0, offline.index + Number(command)));
    }
    render();
    setConnection();
    if (offline && (command === '1' || command === '-1')) {
      connection.querySelector('[data-demo="' + command + '"]:not(:disabled)')?.focus();
    }
  }

  connection.addEventListener('click', event => {
    const button = event.target.closest('[data-demo]');
    if (button) operate(button.dataset.demo);
  });
  document.addEventListener('keydown', event => {
    if (!offline || !['ArrowRight', 'ArrowLeft'].includes(event.key) || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    operate(event.key === 'ArrowLeft' ? '1' : '-1');
  });
  render();
  setConnection();
  if (!offline) connect();
}
