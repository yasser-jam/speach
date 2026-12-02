export const closingTitle = 'ختام التجربة';
export const closingMessage = 'شكراً لمشاركتكم';

export const stages = [
  { id: 'LOBBY', title: 'ردهة الانتظار', group: 'join', hint: 'اعرض رمز الانضمام وانتظر دخول الجمهور.' },
  { id: 'TIME_POLL', title: 'استطلاع الوقت', group: 'time', ballot: 'time', hint: 'اطلب من الجمهور إدخال عدد الساعات أسبوعياً.' },
  { id: 'TIME_RESULTS', title: 'نتائج استطلاع الوقت', group: 'time', hint: 'قارن الوقت الإجمالي بإسقاط التوفير الافتراضي.' },
  { id: 'STUDENT_CASE', title: 'حالة الطالب', group: 'case', hint: 'اقرأ الحالة قبل عرض أي بيانات إضافية.' },
  { id: 'INITIAL_VOTE', title: 'التصويت', group: 'case', ballot: 'initial', hint: 'اطلب اختيار التدخل التربوي ذي الأولوية.' },
  { id: 'INITIAL_RESULTS', title: 'نتائج التصويت', group: 'case', hint: 'اعرض توزيع اختيارات الجمهور.' },
  { id: 'DATA_REVEAL', title: 'لوحة متابعة الطالب', group: 'case', hint: 'أشر إلى نقطة التحوّل المشتركة في الشهر الرابع.' },
  { id: 'END', title: closingTitle, hint: 'اشكر الجمهور على المشاركة.' },
];

export const title = 'التقانة في إدارة التعليم';
export const timeQuestion = 'كم ساعة تقضي أسبوعياً في الأعمال الإدارية الروتينية التي يمكن للتقانة أن تسهم في تسهيلها؟';
export const studentCase = 'طالب كان يتمتع بمستوى دراسي جيد والتزام مقبول، إلا أنه شهد خلال الأشهر الثلاثة الأخيرة تراجعاً واضحاً في تحصيله الدراسي، مع تزايد حالات الغياب والتأخر.';
export const decisionQuestion = 'بصفتك مسؤولاً عن متابعته، أي التدخلات الآتية ستعطيها الأولوية؟';
export const interventions = [
  'إعداد خطة لتعويض الضعف الدراسي.',
  'تشديد المتابعة وضبط الحضور.',
  'مراجعة الأعباء الدراسية والأنشطة الموكلة إليه.',
  'عقد جلسة تربوية فردية لفهم أسباب التغير.',
  'التواصل مع الأسرة لتنظيم عاداته اليومية.',
];

export const studentData = [
  { month: 1, grade: 91, phone: 2, sleep: 8, absence: 1, late: 1 },
  { month: 2, grade: 92, phone: 2, sleep: 8, absence: 0, late: 1 },
  { month: 3, grade: 90, phone: 2.5, sleep: 7.8, absence: 1, late: 2 },
  { month: 4, grade: 83, phone: 4, sleep: 6.8, absence: 3, late: 4 },
  { month: 5, grade: 74, phone: 5.5, sleep: 6, absence: 5, late: 7 },
  { month: 6, grade: 65, phone: 7, sleep: 5.5, absence: 7, late: 9 },
];

export const observations = [
  { month: 4, text: 'لاحظ المدرس تكرار النعاس في الحصص الصباحية.' },
  { month: 5, text: 'أشار الطالب خلال جلسة فردية إلى السهر المتكرر باستخدام الهاتف.' },
  { month: 6, text: 'أفادت الأسرة بتغير واضح في عادات النوم والاستيقاظ.' },
];

export const defaultSettings = { savings: 30, weeks: 40 };
export const demoPeople = 24;
export const demoResponses = {
  time: [3, 5, 6, 8, 8, 4, 10, 12, 6, 7, 5, 9, 14, 4, 7, 8, 6, 11, 12, 5, 7, 3, 10, 8],
  initial: [0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 0],
};

const demoBallots = Object.fromEntries(Object.entries(demoResponses).map(([key, values]) => [
  key, Object.fromEntries(values.map((value, index) => ['demo-' + index, value])),
]));

export function summarize(ballots, settings) {
  const hours = Object.values(ballots.time);
  const total = hours.reduce((sum, amount) => sum + amount, 0);
  const weeklySaved = total * settings.savings / 100;
  const initial = Object.values(ballots.initial);
  return {
    counts: { time: hours.length, initial: initial.length },
    time: { average: hours.length ? total / hours.length : null, total, weeklySaved, annualSaved: weeklySaved * settings.weeks },
    initial: interventions.map((_, option) => initial.filter(value => value === option).length),
  };
}

export function demoSummary(settings) {
  return summarize(demoBallots, settings);
}

export function visibleResults(summary, stage) {
  return {
    time: stage === 'TIME_RESULTS' ? summary.time : null,
    initial: stage === 'INITIAL_RESULTS' ? summary.initial : null,
  };
}
