/* 간병인 청구 → 담당자 문자·메일 알림 (Google Apps Script)
   5분마다 새 소식을 가져와 보냅니다. 웹 앱 배포는 필요 없습니다.
   - 청구 신청: 신청자가 고른 담당자 휴대폰으로 문자 (문자 설정 전이거나 실패하면 메일)
   - 날인된 서류: 담당자 문자 + PDF 메일
   - 가입 신청: 메일 */
const TOKEN = ''; // supabase/care.sql을 실행하면 나오는 「메일 연결번호」를 따옴표 안에 넣으세요

// 문자(솔라피) 설정. 비워 두면 문자 대신 메일로 옵니다. 이 값들은 이 스크립트 안에만 두세요.
const SOLAPI_KEY = '';    // 솔라피 [API Key 관리]의 API Key
const SOLAPI_SECRET = ''; // API Secret
const SMS_FROM = '';      // 솔라피에 등록한 발신번호, 숫자만

const TO = 'insu.law.sw0410@gmail.com';
const ADMIN = 'https://insulawcheonan.com/care-admin.html';
const SB = 'https://xcwcblnndpwzidnvlgev.supabase.co/rest/v1/rpc/';
const KEY = 'sb_publishable_bEbrgGLqGaLP3pSwN4aARA_dSYEvjqE';

// 처음 한 번 이 함수를 골라 실행하세요. 연결을 확인하고 5분마다 자동 실행을 겁니다.
function setup() {
  if (!TOKEN) throw new Error('맨 위 TOKEN에 메일 연결번호를 넣어 주세요.');
  call('care_mail_next', { p_token: TOKEN.trim() });
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'run').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('run').timeBased().everyMinutes(5).create();
  MailApp.sendEmail(TO, '[간병인 청구] 메일 연결 완료', '새 신청이 들어오면 5분 안에 알려 드립니다.\n담당자 문자: ' + (SOLAPI_KEY ? '사용' : '설정 전 (메일로 대신 보냅니다)') + '\n\n신청 관리: ' + ADMIN);
}

// 문자 설정을 넣은 뒤 실행하면 발신번호로 시험 문자를 보냅니다
function testSms() { sms(SMS_FROM, '[간병인 청구] 문자 연결이 완료됐습니다.'); }

function run() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  try {
    for (let i = 0; i < 20 && MailApp.getRemainingDailyQuota() > 0; i++) {
      const m = call('care_mail_next', { p_token: TOKEN.trim() });
      if (!m) return;
      notify(m);
      call('care_mail_sent', { p_token: TOKEN.trim(), p_kind: m.kind, p_id: m.id });
    }
  } finally { lock.releaseLock(); }
}

function notify(m) {
  if (m.kind === 'done') MailApp.sendEmail(compose(m));
  let sent = false;
  if (m.kind !== 'join' && SOLAPI_KEY && m.phone) {
    // 문자에는 환자·병원 정보를 넣지 않습니다
    try { sms(m.phone, '[간병인 청구] ' + m.data.cgName + (m.kind === 'new' ? '님 신청이 접수됐습니다.' : '님 서류가 완성됐습니다.') + '\n' + ADMIN); sent = true; }
    catch (e) { console.error(e); }
  }
  if (m.kind === 'join' || (m.kind === 'new' && !sent)) MailApp.sendEmail(compose(m));
}

function sms(to, text) {
  if (!SOLAPI_KEY || !SOLAPI_SECRET || !SMS_FROM) throw new Error('맨 위 솔라피 설정 세 가지를 넣어 주세요.');
  const date = new Date().toISOString(), salt = Utilities.getUuid().replace(/-/g, '');
  const sign = Utilities.computeHmacSha256Signature(date + salt, SOLAPI_SECRET.trim()).map(b => ('0' + (b & 255).toString(16)).slice(-2)).join('');
  const r = UrlFetchApp.fetch('https://api.solapi.com/messages/v4/send-many/fast', { method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'HMAC-SHA256 apiKey=' + SOLAPI_KEY.trim() + ', date=' + date + ', salt=' + salt + ', signature=' + sign },
    payload: JSON.stringify({ messages: [{ to: to.replace(/\D/g, ''), from: SMS_FROM.replace(/\D/g, ''), text: text }] }) });
  const j = JSON.parse(r.getContentText() || '{}'), bad = (j.failedMessageList || [])[0];
  if (r.getResponseCode() >= 300 || bad) throw new Error('문자 발송 실패: ' + ((bad && bad.statusMessage) || j.errorMessage || r.getResponseCode()));
}

function compose(m) {
  const d = m.data;
  if (m.kind === 'join') return { to: TO, name: '간병인 청구', subject: '[간병인 가입 신청] ' + d.name,
    body: '성명: ' + d.name + '\n생년월일: ' + d.birth + '\n연락처: ' + d.phone + '\n이메일: ' + d.email + '\n\n인트로컴퍼니 소속이 맞는지 확인한 뒤 승인해 주세요.\n' + ADMIN };
  const info = '담당자: ' + (m.staff || '-') + '\n간병인: ' + d.cgName + ' (' + d.cgTel + ')\n환자: ' + d.ptName + '\n관계: ' + d.relation + '\n병원: ' + d.hospital +
    '\n간병기간: ' + d.from + ' ~ ' + d.to + ' (' + m.count + '일)\n간병료: ' + Number(d.fee * m.count).toLocaleString('ko-KR') + '원';
  if (m.kind === 'new') return { to: TO, name: '간병인 청구', subject: '[간병인 청구 신청] ' + d.cgName + ' / 환자 ' + d.ptName,
    body: info + '\n이체확인증: ' + (m.files ? m.files + '장' : '없음') + '\n\n내용을 확인하고 날인해 주세요.\n' + ADMIN };
  const file = ('간병인청구_' + d.cgName + '_' + d.ptName + '_' + d.from.replace(/-/g, '') + '.pdf').replace(/[\\/:*?"<>|\s]/g, '');
  return { to: TO, name: '간병인 청구', subject: '[간병인 청구 서류] ' + d.cgName + ' / 환자 ' + d.ptName, body: info + '\n\n날인된 서류를 첨부합니다.',
    attachments: [Utilities.newBlob(Utilities.base64Decode(m.pdf), 'application/pdf', file)] };
}

function call(fn, body) {
  const r = UrlFetchApp.fetch(SB + fn, { method: 'post', contentType: 'application/json', headers: { apikey: KEY }, payload: JSON.stringify(body), muteHttpExceptions: true });
  if (r.getResponseCode() >= 300) throw new Error('서버 연결 실패 (' + r.getResponseCode() + '): ' + r.getContentText().slice(0, 200));
  const t = r.getContentText();
  return t ? JSON.parse(t) : null;
}
