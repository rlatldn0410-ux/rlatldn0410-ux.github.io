/* 간병인 청구 신청함 (Google Apps Script 웹 앱)
   간병인이 신청하면 이 계정의 구글 드라이브 「간병인 청구 신청함」 폴더에 비공개로 저장하고, 업무툴 직원이 홈페이지에서 꺼내 봅니다.
   - 신청: 간병인 청구에 가입해 로그인한 회원만
   - 보기: 업무툴에서 승인된 직원만. 자기 앞으로 온 신청만 보이고, 관리자는 모두 봅니다
   로그인은 업무툴 서버(Supabase)에 물어 확인합니다. 비밀번호나 연결번호는 이 파일에 없습니다. */
const SB = 'https://xcwcblnndpwzidnvlgev.supabase.co', KEY = 'sb_publishable_bEbrgGLqGaLP3pSwN4aARA_dSYEvjqE';
const HEAD = ['번호', '신청일시', '담당자', '간병인', '간병인 연락처', '환자', '간병 시작', '간병 종료', '일수', '확인한 직원', '파일', '회원'];
// 인감 날인: 직원이 요청하면 아래 두 사람만 승인(날인본 올리기)하거나 돌려보냅니다
const SEALERS = ['김용기', '김시우'];
const SEAL_HEAD = ['번호', '요청일시', '요청한 직원', '직원 계정', '간병인', '환자', '간병 시작', '간병 종료', '상태', '처리한 사람', '처리일시', '요청 파일', '날인본', '돌려보낸 이유'];
const DAY_MAX = 10, ASK_MAX = 50, FILE_MAX = 12 * 1024 * 1024;

// 처음 한 번 이 함수를 골라 「실행」하세요. 권한을 허용하면 저장할 폴더와 목록을 만듭니다.
function setup() {
  store_();
  UrlFetchApp.fetch(SB + '/auth/v1/settings', { headers: { apikey: KEY } });
  console.log('준비가 끝났습니다. 이제 오른쪽 위 「배포」를 눌러 주세요.');
}

function doGet() { return json_({ care: 2, social: socialOn_() }); }

function doPost(e) {
  try {
    const q = JSON.parse(e.postData.contents), run = { submit: submit_, list: list_, get: get_, sync: sync_, tels: tels_, sealAsk: sealAsk_, sealList: sealList_, sealGet: sealGet_, sealDone: sealDone_, sealBack: sealBack_, bizGet: bizGet_, bizSet: bizSet_, social: social_, socialJoin: socialJoin_, socialSet: socialSet_ }[q.act];
    if (!run) throw new Error('bad_request');
    return json_(run(q));
  } catch (err) {
    const known = /^(login|not_member|not_staff|too_many|bad_data|bad_request|not_found|already|social|social_off|ticket)$/.test(err.message);
    if (!known) console.error(err);
    return json_(err.why ? { error: err.message, why: err.why } : { error: known ? err.message : 'server' });
  }
}

function submit_(q) {
  const u = user_(q.token), m = u.user_metadata || {};
  if (m.kind !== 'care') throw new Error('not_member');
  const row = { staff: str_(q.staff, 20), pt: str_(q.pt, 20), from: ymd_(q.from), to: ymd_(q.to), days: Math.floor(Number(q.days)) };
  if (!(row.days > 0 && row.days < 400)) throw new Error('bad_data');
  const bytes = pdf_(q.pdf);
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const st = store_(), since = Date.now() - 864e5;
    if (rows_(st.sheet).filter(r => r.uid === u.id && r.at > since).length >= DAY_MAX) throw new Error('too_many');
    const id = Utilities.getUuid(), name = str_(m.name, 40);
    const file = st.folder.createFile(blob_(bytes, '간병인신청_' + name + '_' + row.from.replace(/-/g, '')));
    st.sheet.appendRow([id, new Date(), row.staff, name, String(m.phone || '').slice(0, 20), row.pt, row.from, row.to, row.days, '', file.getId(), u.id].map(text_));
    return { ok: true };
  } finally { lock.releaseLock(); }
}

function list_(q) {
  const me = staff_(q.token);
  return { admin: me.admin, rows: rows_(store_().sheet).filter(r => sees_(me, r)).sort((a, b) => b.at - a.at).slice(0, 300)
    .map(r => ({ id: r.id, at: r.at, staff: r.staff, name: r.name, phone: r.phone, pt: r.pt, from: r.from, to: r.to, days: r.days, seen: r.seen })) };
}

function get_(q) {
  const me = staff_(q.token), sheet = store_().sheet, r = rows_(sheet).find(x => x.id === q.id && sees_(me, x));
  if (!r) throw new Error('not_found');
  const pdf = read_(r.file);
  if (!r.seen) sheet.getRange(r.line, 10).setValue(text_(me.name));
  return { pdf: pdf };
}

/* ---------- 인감 날인 요청 ---------- */
// 업무툴 이름만으로는 믿지 않고, 관리자이거나 관리자가 업무툴을 열 때 확인된 계정이어야 합니다 (sync_가 적은 staff:이름)
function canSeal_(me) {
  const n = bare_(me.name); if (SEALERS.indexOf(n) < 0) return false;
  return me.admin ? owns_(me) : PropertiesService.getScriptProperties().getProperty('staff:' + n) === me.uid;
}
function sealer_(token) { const me = staff_(token); if (!canSeal_(me)) throw new Error('not_staff'); return me; }
// 신청 목록과 같은 시트 파일의 두 번째 탭에 적습니다
function sealSheet_(sheet) {
  const book = sheet.getParent(); let sh = book.getSheetByName('날인 요청');
  if (!sh) { sh = book.insertSheet('날인 요청', 1); sh.getRange(1, 1, 1, SEAL_HEAD.length).setValues([SEAL_HEAD]); sh.setFrozenRows(1); }
  return sh;
}
function sealRows_(sh) {
  const s = v => String(v == null ? '' : v).replace(/^'/, ''), t = v => v ? new Date(v).getTime() : 0;
  return sh.getDataRange().getValues().slice(1).map((v, i) => ({ line: i + 2, id: s(v[0]), at: t(v[1]), by: s(v[2]), uid: s(v[3]), name: s(v[4]), pt: s(v[5]), from: s(v[6]), to: s(v[7]), state: s(v[8]), doneBy: s(v[9]), doneAt: t(v[10]), ask: s(v[11]), done: s(v[12]), why: s(v[13]) })).filter(r => r.id);
}
function locked_(fn) { const lock = LockService.getScriptLock(); lock.waitLock(20000); try { return fn(); } finally { SpreadsheetApp.flush(); lock.releaseLock(); } }
function sealAsk_(q) {
  const me = staff_(q.token), row = [str_(q.name, 40), str_(q.pt, 20), ymd_(q.from), ymd_(q.to)], bytes = pdf_(q.pdf);
  return locked_(() => {
    const st = store_(), sh = sealSheet_(st.sheet), since = Date.now() - 864e5;
    if (sealRows_(sh).filter(r => r.uid === me.uid && r.at > since).length >= ASK_MAX) throw new Error('too_many');
    const file = st.folder.createFile(blob_(bytes, '날인요청_' + row[0] + '_' + row[2].replace(/-/g, '')));
    sh.appendRow([Utilities.getUuid(), new Date(), me.name, me.uid].concat(row, ['요청', '', '', file.getId(), '', '']).map(text_));
    return { ok: true };
  });
}
// 승인하는 두 사람은 모든 요청을, 다른 직원은 자기가 한 요청만 봅니다
function sealList_(q) {
  const me = staff_(q.token), can = canSeal_(me);
  return { can: can, rows: sealRows_(sealSheet_(store_().sheet)).filter(r => can || r.uid === me.uid).sort((a, b) => (b.state === '요청') - (a.state === '요청') || b.at - a.at).slice(0, 200)
    .map(r => ({ id: r.id, at: r.at, by: r.by, name: r.name, pt: r.pt, from: r.from, to: r.to, state: r.state, doneBy: r.doneBy, doneAt: r.doneAt, why: r.why })) };
}
function sealGet_(q) {
  const me = staff_(q.token), r = sealRows_(sealSheet_(store_().sheet)).find(x => x.id === q.id && (x.uid === me.uid || canSeal_(me)));
  if (!r) throw new Error('not_found');
  return { pdf: read_(r.state === '승인' ? r.done : r.ask) };
}
function sealFind_(sh, id) {
  const r = sealRows_(sh).find(x => x.id === id);
  if (!r) throw new Error('not_found');
  if (r.state !== '요청') throw new Error('already');
  return r;
}
function sealDone_(q) {
  const me = sealer_(q.token), bytes = pdf_(q.pdf);
  return locked_(() => {
    const st = store_(), sh = sealSheet_(st.sheet), r = sealFind_(sh, q.id);
    const file = st.folder.createFile(blob_(bytes, '날인본_' + r.name + '_' + r.from.replace(/-/g, '')));
    sh.getRange(r.line, 9, 1, 5).setValues([['승인', me.name, new Date(), r.ask, file.getId()].map(text_)]);
    return { ok: true };
  });
}
function sealBack_(q) {
  const me = sealer_(q.token), why = str_(q.why, 200);
  return locked_(() => {
    const sh = sealSheet_(store_().sheet), r = sealFind_(sh, q.id);
    sh.getRange(r.line, 9, 1, 6).setValues([['반려', me.name, new Date(), r.ask, '', why].map(text_)]);
    return { ok: true };
  });
}

/* ---------- 사업자등록증: 승인된 직원이 만드는 모든 PDF에 자동으로 묶입니다. 등록은 인감을 승인하는 두 사람만 ---------- */
function bizGet_(q) {
  const me = staff_(q.token), id = PropertiesService.getScriptProperties().getProperty('biz'); let pdf = '';
  if (id) try { pdf = read_(id); } catch (e) { if (e.message !== 'not_found') throw e; }
  return { can: canSeal_(me), pdf: pdf };
}
function bizSet_(q) {
  sealer_(q.token); const bytes = pdf_(q.pdf);
  return locked_(() => {
    PropertiesService.getScriptProperties().setProperty('biz', store_().folder.createFile(blob_(bytes, '사업자등록증')).getId());
    return { ok: true };
  });
}

/* ---------- 간편가입: 네이버·카카오·구글로 본인 확인 → 일반회원 가입·로그인 ----------
   각 회사에서 받는 것은 회원 식별번호 하나뿐입니다. 이메일을 받으면 같은 이메일의 직원 계정과 섞일 수 있어 받지 않습니다.
   업무툴 서버의 계정은 식별번호로 만든 아이디·비밀번호로 여기서만 만들고 엽니다(직원 가입과 섞이지 않음). 비밀번호는 화면으로 보내지 않습니다.
   스크립트 속성 socialKey를 지우면 간편가입한 회원이 다시 로그인할 수 없습니다. 지우지 마세요. */
const BACK = 'https://insulawcheonan.com/care.html';
const SOCIAL = {
  naver: { token: 'https://nid.naver.com/oauth2.0/token', me: 'https://openapi.naver.com/v1/nid/me', id: j => j.response && j.response.id },
  kakao: { token: 'https://kauth.kakao.com/oauth/token', me: 'https://kapi.kakao.com/v2/user/me', id: j => j.id },
  google: { token: 'https://oauth2.googleapis.com/token', me: 'https://openidconnect.googleapis.com/v1/userinfo', id: j => j.sub },
};
function socialCfg_(p) { return JSON.parse(PropertiesService.getScriptProperties().getProperty('social:' + p) || 'null'); }
// 가입 화면이 버튼을 켜는 데 쓰는 공개 정보. 비밀 키는 넣지 않습니다
function socialOn_() {
  const out = {};
  Object.keys(SOCIAL).forEach(p => { const c = socialCfg_(p); if (c) out[p] = { id: c.id, open: !!c.open }; });
  return out;
}
// 관리자만: 각 회사에서 받은 키를 저장. 비밀 키를 비우면 저장된 것을 그대로 두고, 아이디까지 비우면 끕니다
function socialSet_(q) {
  if (!staff_(q.token).admin) throw new Error('not_staff');
  if (!Object.prototype.hasOwnProperty.call(SOCIAL, q.p)) throw new Error('bad_data');
  const p = PropertiesService.getScriptProperties(), old = socialCfg_(q.p), id = String(q.id || '').trim(), key = String(q.secret || '').trim() || (old && old.id === id ? old.secret : '');
  if (!id) p.deleteProperty('social:' + q.p);
  else {
    if (!/^[\w.-]{6,200}$/.test(id) || !/^[\w.~+\/=-]{6,300}$/.test(key)) throw new Error('bad_data');
    p.setProperty('social:' + q.p, JSON.stringify({ id: id, secret: key, open: q.open === true }));
  }
  return { social: socialOn_() };
}
function mac_(text) {
  const p = PropertiesService.getScriptProperties(); let k = p.getProperty('socialKey');
  if (!k) k = locked_(() => { if (!p.getProperty('socialKey')) p.setProperty('socialKey', Utilities.getUuid() + Utilities.getUuid()); return p.getProperty('socialKey'); });
  return Utilities.computeHmacSha256Signature(text, k, Utilities.Charset.UTF_8).map(b => ('0' + ((b + 256) % 256).toString(16)).slice(-2)).join('');
}
function socialFail_(why) { const e = new Error('social'); e.why = String(why || '').replace(/[^\w.-]/g, '').slice(0, 40) || 'unknown'; return e; }
function fetchJson_(url, opt) {
  const r = UrlFetchApp.fetch(url, Object.assign({ muteHttpExceptions: true }, opt)); let j = {};
  try { j = JSON.parse(r.getContentText()) || {}; } catch (e) {}
  return { code: r.getResponseCode(), j: j };
}
const cred_ = (p, id) => ({ email: p + '-' + mac_('id:' + p + ':' + id).slice(0, 32) + '@login.insulawcheonan.com', password: 'Aa1!' + mac_('pw:' + p + ':' + id).slice(0, 60) });
const pick_ = j => ({ access_token: j.access_token, refresh_token: j.refresh_token, expires_in: j.expires_in, user: { id: j.user.id, email: j.user.email, user_metadata: j.user.user_metadata } });
const auth_ = (path, body) => fetchJson_(SB + '/auth/v1/' + path, { method: 'post', contentType: 'application/json', headers: { apikey: KEY }, payload: JSON.stringify(body) });
function socialLogin_(p, id) {
  const r = auth_('token?grant_type=password', cred_(p, id));
  if (r.code === 200 && r.j.access_token) return pick_(r.j);
  if (r.code === 400 && /invalid_credentials|invalid login/i.test([r.j.error_code, r.j.msg, r.j.error_description].join(' '))) return null; // 아직 가입 전
  throw new Error('server');
}
// 로그인 버튼을 누르고 돌아온 사람: 가입한 회원이면 바로 로그인, 처음이면 가입을 마칠 수 있는 확인표(30분)를 줍니다
function social_(q) {
  const s = Object.prototype.hasOwnProperty.call(SOCIAL, q.p) && SOCIAL[q.p], c = s && socialCfg_(q.p);
  if (!c) throw new Error('social_off');
  if (typeof q.code !== 'string' || !q.code || q.code.length > 3000) throw new Error('bad_data');
  const t = fetchJson_(s.token, { method: 'post', payload: { grant_type: 'authorization_code', client_id: c.id, client_secret: c.secret, redirect_uri: BACK, code: q.code, state: String(q.state || '').slice(0, 100) } });
  if (!t.j.access_token) throw socialFail_(t.j.error_code || t.j.error || t.code);
  const m = fetchJson_(s.me, { headers: { Authorization: 'Bearer ' + t.j.access_token } }), id = m.code === 200 && s.id(m.j);
  if (!id) throw socialFail_('me' + m.code);
  const ses = socialLogin_(q.p, String(id));
  if (ses) return { session: ses };
  const body = Utilities.base64EncodeWebSafe(JSON.stringify([q.p, String(id), Date.now() + 18e5]));
  return { ticket: body + '.' + mac_('tk:' + body) };
}
function socialJoin_(q) {
  const [body, sig] = String(q.ticket || '').split('.');
  if (!body || sig !== mac_('tk:' + body)) throw new Error('ticket');
  const [p, id, end] = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(body)).getDataAsString());
  if (Date.now() > end) throw new Error('ticket');
  const name = str_(q.name, 20), birth = str_(q.birth, 8), phone = str_(q.phone, 13);
  if (!/^\d{8}$/.test(birth) || !/^0[\d-]{8,12}$/.test(phone)) throw new Error('bad_data');
  const r = auth_('signup', Object.assign(cred_(p, id), { data: { kind: 'care', name: name, birth: birth, phone: phone, org: '간병인 회원 (직원 아님·승인 금지)', agree: ymd_(q.agree) } }));
  if (r.code === 200 && r.j.access_token) return { session: pick_(r.j) };
  const ses = socialLogin_(p, id); // 두 번 눌러 이미 가입된 경우
  if (!ses) throw new Error('server');
  return { session: ses };
}

// 관리자가 업무툴을 열거나 직원을 승인하면 홈페이지가 부릅니다. 승인된 직원 명단에서 담당자(q.names)의 휴대폰과 계정을 새로 적습니다
function sync_(q) {
  const me = staff_(q.token);
  if (!me.admin) throw new Error('not_staff');
  if (!Array.isArray(q.names) || !q.names.length || q.names.length > 100) throw new Error('bad_data');
  const r = UrlFetchApp.fetch(SB + '/rest/v1/staff?select=id,name,phone,org&status=eq.approved', { headers: { apikey: KEY, Authorization: 'Bearer ' + q.token }, muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw new Error('server');
  const all = JSON.parse(r.getContentText()).filter(x => String(x.org || '').indexOf('간병인 회원') !== 0), p = PropertiesService.getScriptProperties(), tels = {};
  if (!all.length) throw new Error('server');
  q.names.map(bare_).filter(Boolean).forEach(n => {
    // 같은 이름이 여럿이면 전에 확인한 계정만 인정합니다. 확인된 계정이 없으면 번호를 넣지 않습니다
    const same = all.filter(x => bare_(x.name) === n), own = p.getProperty('staff:' + n), it = same.find(x => x.id === own) || (same.length === 1 ? same[0] : null);
    if (!it) return;
    if (it.id !== own) p.setProperty('staff:' + n, it.id);
    const tel = String(it.phone || '').replace(/\D/g, '');
    if (/^01\d{8,9}$/.test(tel)) tels[n] = tel.replace(/^(\d{3})(\d{3,4})(\d{4})$/, '$1-$2-$3');
  });
  p.setProperty('tels', JSON.stringify(tels));
  return { count: Object.keys(tels).length };
}
// 담당자 번호: 로그인한 사람에게만 알려 줍니다
function tels_(q) {
  user_(q.token);
  return { tels: JSON.parse(PropertiesService.getScriptProperties().getProperty('tels') || '{}') };
}

const bare_ = v => String(v || '').replace(/\s/g, '');
function sees_(me, r) { return me.admin || (!!bare_(me.name) && bare_(me.name) === bare_(r.staff) && owns_(me)); }
// 직원은 업무툴에서 자기 이름을 바꿀 수 있으므로, 담당자 이름마다 처음 본 계정 하나만 인정합니다
function owns_(me) {
  if (me.own === undefined) {
    const p = PropertiesService.getScriptProperties(), k = 'staff:' + bare_(me.name);
    if (!p.getProperty(k)) p.setProperty(k, me.uid);
    me.own = p.getProperty(k) === me.uid;
  }
  return me.own;
}
// 담당자가 업무툴 계정을 새로 만들어 신청이 안 보이면 이 함수를 골라 한 번 「실행」하세요. 계정 연결만 지우고 신청은 그대로 둡니다
function resetStaff() {
  const p = PropertiesService.getScriptProperties();
  Object.keys(p.getProperties()).filter(k => k.indexOf('staff:') === 0).forEach(k => p.deleteProperty(k));
}

// 로그인 확인
function user_(token) {
  if (!/^[\w.-]{20,4000}$/.test(token || '')) throw new Error('login');
  const r = UrlFetchApp.fetch(SB + '/auth/v1/user', { headers: { apikey: KEY, Authorization: 'Bearer ' + token }, muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw new Error('login');
  return JSON.parse(r.getContentText());
}
function staff_(token) {
  const u = user_(token);
  if ((u.user_metadata || {}).kind === 'care') throw new Error('not_staff');
  const r = UrlFetchApp.fetch(SB + '/rest/v1/rpc/touch', { method: 'post', contentType: 'application/json', headers: { apikey: KEY, Authorization: 'Bearer ' + token }, payload: '{"v":"L3.0"}', muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw new Error('not_staff');
  const j = JSON.parse(r.getContentText()), me = Array.isArray(j) ? j[0] : j;
  if (!me || me.status !== 'approved') throw new Error('not_staff');
  return { uid: u.id, name: me.name || '', admin: me.role === 'admin' };
}

// 받은 값 확인
function str_(v, n) { v = String(v == null ? '' : v).trim(); if (!v || v.length > n) throw new Error('bad_data'); return v; }
function ymd_(v) { if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new Error('bad_data'); return v; }
function pdf_(v) {
  if (typeof v !== 'string' || v.length > FILE_MAX * 4 / 3) throw new Error('bad_data');
  const bytes = Utilities.base64Decode(v);
  if (String.fromCharCode.apply(null, bytes.slice(0, 5)) !== '%PDF-') throw new Error('bad_data');
  return bytes;
}
function blob_(bytes, name) { return Utilities.newBlob(bytes, 'application/pdf', (name + '.pdf').replace(/[\\/:*?"<>|\s]/g, '')); }
function read_(id) {
  let file; try { file = DriveApp.getFileById(id); } catch (e) { throw new Error('not_found'); }
  if (file.isTrashed()) throw new Error('not_found');
  return Utilities.base64Encode(file.getBlob().getBytes());
}

// 저장할 폴더와 목록 시트 (없으면 만듦)
function store_() {
  const p = PropertiesService.getScriptProperties(); let f = p.getProperty('folder'), b = p.getProperty('sheet');
  if (!f || !b) {
    const folder = DriveApp.createFolder('간병인 청구 신청함'), book = SpreadsheetApp.create('간병인 청구 신청 목록');
    DriveApp.getFileById(book.getId()).moveTo(folder);
    const sh = book.getSheets()[0]; sh.getRange(1, 1, 1, HEAD.length).setValues([HEAD]); sh.setFrozenRows(1); SpreadsheetApp.flush();
    f = folder.getId(); b = book.getId(); p.setProperties({ folder: f, sheet: b });
  }
  return { folder: DriveApp.getFolderById(f), sheet: SpreadsheetApp.openById(b).getSheets()[0] };
}
// 시트가 날짜나 수식으로 바꾸지 않게 글자는 글자로 적습니다
function text_(v) { return typeof v === 'string' && v ? "'" + v : v; }
function rows_(sheet) {
  const str = v => String(v).replace(/^'/, '');
  return sheet.getDataRange().getValues().slice(1).map((v, i) => ({ line: i + 2, id: str(v[0]), at: new Date(v[1]).getTime(), staff: str(v[2]), name: str(v[3]), phone: str(v[4]), pt: str(v[5]), from: str(v[6]), to: str(v[7]), days: Number(v[8]), seen: str(v[9]), file: str(v[10]), uid: str(v[11]) })).filter(r => r.id);
}
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
