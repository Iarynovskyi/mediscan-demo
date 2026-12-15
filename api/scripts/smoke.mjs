import { readFile } from 'node:fs/promises';

const base = (process.argv[2] ?? 'http://localhost:3000').replace(/\/$/, '');
const imagePath = process.argv[3] ?? 'seed/images/00000075_000.png';
const t0 = Date.now();
const log = (m) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s] ${m}`);

class Client {
  constructor() {
    this.cookie = '';
    this.csrf = '';
  }
  async req(method, path, body, { raw = false, redirect = 'manual', headers = {} } = {}) {
    const h = { cookie: this.cookie, ...headers };
    if (method !== 'GET') h['x-csrf-token'] = this.csrf;
    let payload = body;
    if (body && !(body instanceof FormData)) {
      h['content-type'] = 'application/json';
      payload = JSON.stringify(body);
    }
    const res = await fetch(base + path, { method, headers: h, body: payload, redirect });
    const set = res.headers.getSetCookie?.() ?? [];
    for (const c of set) if (c.startsWith('ms_session=')) this.cookie = c.split(';')[0];
    if (raw) return res;
    const text = await res.text();
    const data = text ? JSON.parse(text) : null;
    if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${text.slice(0, 300)}`);
    return data;
  }
  async login(login, password) {
    const r = await this.req('POST', '/api/auth/login', { login, password });
    this.csrf = r.csrfToken;
    return r;
  }
}

const need = (k) => {
  if (!process.env[k]) throw new Error(`немає ${k}`);
  return process.env[k];
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const health = await (await fetch(`${base}/api/health`)).json();
log(`health: ${health.status}`);
const deep = await (await fetch(`${base}/api/health/deep`)).json();
log(
  `health/deep: ${deep.status} db ${deep.db.ok} storage ${deep.storage.ok} model ${deep.model.ok} (${deep.model.ms} ms)`,
);

const doctor = new Client();
const lab = new Client();
const admin = new Client();
for (const [c, login, env] of [
  [doctor, 'doctor', 'DEMO_DOCTOR_PASSWORD'],
  [lab, 'lab', 'DEMO_LAB_PASSWORD'],
  [admin, 'admin', 'DEMO_ADMIN_PASSWORD'],
]) {
  const r = await c.login(login, need(env));
  log(`вхід ${login}: ролі ${r.user?.roles?.join(',') ?? '?'}`);
}

const list = await doctor.req('GET', '/api/studies?pageSize=50');
log(`робочий список лікаря: ${list.total ?? list.items?.length} досліджень`);
const forbidden = await lab.req('GET', `/api/studies/${list.items[0].id}`, null, { raw: true });
log(`лаборант → /api/studies/:id (картка лише лікарю): ${forbidden.status}`);
const conns = await admin.req('GET', '/api/admin/connections');
log(
  `адмін: модель ${conns.inference.ok}, B2 ${conns.storage.ok}, БД ${conns.db.ok}, досліджень ${conns.demo.studies}`,
);

const bad = new FormData();
bad.append('files', new Blob([Buffer.from('GIF89a not an image')]), 'x.gif');
bad.append('patientName', 'Smoke Test');
const badRes = await lab.req('POST', '/api/uploads', bad);
log(`GIF відхилено: ${badRes.items[0].ok === false} (${badRes.items[0].error?.code})`);

const today = new Date().toISOString().slice(0, 10);
const form = new FormData();
const img = await readFile(imagePath);
form.append('files', new Blob([img], { type: 'image/png' }), imagePath.split('/').pop());
form.append('view', 'PA');
form.append('patientName', 'Smoke Test');
form.append('studyDate', today);
form.append('note', 'smoke');
const up = await lab.req('POST', '/api/uploads', form);
const item = up.items[0];
if (!item.ok) throw new Error(`завантаження: ${JSON.stringify(item.error)}`);
const studyId = item.upload.studyId;
log(`завантажено: ${item.upload.numberLabel}, пацієнт ${item.upload.patientCode}`);

let since = new Date(Date.now() - 5000).toISOString();
let status = 'received';
const deadline = Date.now() + 5 * 60_000;
while (!['done', 'unreliable', 'failed'].includes(status)) {
  if (Date.now() > deadline) throw new Error('аналіз не завершився за 5 хв');
  await sleep(3000);
  const ch = await doctor.req('GET', `/api/changes?since=${encodeURIComponent(since)}`);
  since = ch.now;
  const mine = ch.changes.find((c) => c.studyId === studyId);
  if (mine && mine.status !== status) {
    status = mine.status;
    log(
      `опитування /api/changes: ${status}${mine.risk ? `, ризик ${mine.risk}` : ''}${mine.critical ? `, критичні ${mine.critical.join(',')}` : ''}`,
    );
  }
}
if (status === 'failed') throw new Error('аналіз завершився помилкою');

const card = await doctor.req('GET', `/api/studies/${studyId}`);
const top = card.analysis.predictions
  .slice()
  .sort((a, b) => b.probability - a.probability)
  .slice(0, 3)
  .map((p) => `${p.name_en} ${(p.probability * 100).toFixed(0)}%`);
log(`картка: ризик ${card.risk}, ${top.join(', ')}`);

const imgRes = await doctor.req('GET', `/api/studies/${studyId}/image`, null, { raw: true });
const signed = imgRes.headers.get('location');
const imgGet = await fetch(signed);
log(
  `знімок: ${imgRes.status} → B2 ${imgGet.status} ${imgGet.headers.get('content-type')} ${(await imgGet.arrayBuffer()).byteLength} Б`,
);
const anon = await fetch(signed.split('?')[0]);
log(`B2 без підпису: ${anon.status}`);

const main = card.analysis.predictions.find(
  (p) => p.level && p.level !== 'unlikely' && p.name_en !== 'No Finding',
);
if (main) {
  const t = Date.now();
  const hm = await doctor.req('GET', `/api/studies/${studyId}/heatmap?class=${main.id}`, null, { raw: true });
  const hmGet = hm.status === 302 ? await fetch(hm.headers.get('location')) : hm;
  log(`теплова карта ${main.name_en}: ${hm.status} → ${hmGet.status}, ${Date.now() - t} мс`);
}

const sys = await doctor.req('GET', `/api/studies/${studyId}/system-report.pdf?lang=uk`, null, { raw: true });
const sysPdf = Buffer.from(await sys.arrayBuffer());
log(`PDF системи: ${sys.status} ${sysPdf.subarray(0, 5).toString()} ${sysPdf.length} Б`);

await doctor.req('POST', `/api/studies/${studyId}/lock`, { mode: 'open' });
const review = await doctor.req('GET', `/api/studies/${studyId}/review`);
const verdicts = card.analysis.predictions
  .filter((p) => p.level && p.level !== 'unlikely' && p.name_en !== 'No Finding')
  .map((p) => ({ classId: p.id, verdict: 'agree' }));
await doctor.req('PUT', `/api/studies/${studyId}/review`, {
  verdicts,
  conclusion: review.conclusionTemplate,
});
log(`висновок збережено (${verdicts.length} оцінок)`);
const confirmed = await doctor.req('POST', `/api/studies/${studyId}/review/confirm`, {});
log(`підтверджено: ${confirmed.confirmed?.login ?? '?'}`);

const pdf = await doctor.req('GET', `/api/studies/${studyId}/report.pdf?lang=uk`, null, { raw: true });
const pdfBuf = Buffer.from(await pdf.arrayBuffer());
log(`PDF звіту: ${pdf.status} ${pdfBuf.subarray(0, 5).toString()} ${pdfBuf.length} Б`);

const audit = await admin.req('GET', '/api/audit?pageSize=8');
log(`журнал: ${audit.items.map((a) => a.action).join(', ')}`);
const stats = await doctor.req('GET', `/api/stats?from=${today}&to=${today}`);
log(`статистика: ${JSON.stringify(stats.studies)}`);

if (process.env.SMOKE_BURST) {
  const burst = new FormData();
  const files = (await import('node:fs')).readdirSync('seed/images').slice(0, 5);
  for (const f of files)
    burst.append('files', new Blob([await readFile(`seed/images/${f}`)], { type: 'image/png' }), f);
  burst.append('patientName', 'Smoke Test');
  const r = await lab.req('POST', '/api/uploads', burst);
  const ids = new Set(r.items.filter((i) => i.ok).map((i) => i.upload.studyId));
  log(`пакет: прийнято ${ids.size} з ${files.length}`);
  let s2 = new Date(Date.now() - 5000).toISOString();
  const done = new Set();
  while (done.size < ids.size) {
    await sleep(3000);
    const ch = await doctor.req('GET', `/api/changes?since=${encodeURIComponent(s2)}`);
    s2 = ch.now;
    for (const c of ch.changes)
      if (ids.has(c.studyId) && ['done', 'unreliable', 'failed'].includes(c.status)) done.add(c.studyId);
  }
  log(`пакет проаналізовано: ${done.size}`);
}
log('OK');
