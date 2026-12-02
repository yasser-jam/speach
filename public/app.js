import { alertBox, setMode, shell, stageHeading } from './ui.js';

const path = location.pathname.replace(/\/$/, '');
const role = path === '/admin' ? 'admin' : path === '/join' ? 'join' : 'display';
const app = document.querySelector('#app');
shell(app, role);
const stage = document.querySelector('#stage');
const connection = document.querySelector('#connection');
const standby = 'standby' in document.documentElement.dataset;

if (role === 'display') {
  const { mountDisplay } = await import('./display.js');
  mountDisplay(stage, connection);
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
} else if (standby) {
  setMode('offline');
  stage.innerHTML = '<div class="participant-card panel">' +
    stageHeading('الجلسة المباشرة', 'الجلسة غير متاحة حالياً') +
    alertBox('يمكنك متابعة مراحل العرض بالبيانات التجريبية.') +
    '<a class="button primary wide" href="/display?demo=1">فتح العرض الاحتياطي</a></div>';
} else if (role === 'join') {
  const { mountJoin } = await import('./join.js');
  mountJoin(stage, connection);
} else {
  const { mountAdmin } = await import('./admin.js');
  mountAdmin(stage, connection);
}
