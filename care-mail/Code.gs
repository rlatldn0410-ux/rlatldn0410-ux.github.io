/* 간병인 청구 → 메일 발송 (Google Apps Script)
   5분마다 새 가입 신청·청구 신청·날인된 PDF를 가져와 메일로 보냅니다. 웹 앱 배포는 필요 없습니다. */
const TOKEN = ''; // supabase/care.sql을 실행하면 나오는 「메일 연결번호」를 따옴표 안에 넣으세요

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
  MailApp.sendEmail(TO, '[간병인 청구] 메일 연결 완료', '새 신청이 들어오면 5분 안에 이 주소로 메일이 옵니다.\n\n신청 관리: ' + ADMIN);
}

function run() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  try {
    for (let i = 0; i < 20 && MailApp.getRemainingDailyQuota() > 0; i++) {
      const m = call('care_mail_next', { p_token: TOKEN.trim() });
      if (!m) return;
      MailApp.sendEmail(compose(m));
      call('care_mail_sent', { p_token: TOKEN.trim(), p_kind: m.kind, p_id: m.id });
    }
  } finally { lock.releaseLock(); }
}

function compose(m) {
  const d = m.data;
  if (m.kind === 'join') return { to: TO, name: '간병인 청구', subject: '[간병인 가입] ' + d.name,
    body: '성명: ' + d.name + '\n생년월일: ' + d.birth + '\n연락처: ' + d.phone + '\n이메일: ' + d.email + '\n\n가입과 동시에 청구를 신청할 수 있습니다. 인트로컴퍼니 소속이 아니면 회원 목록에서 차단해 주세요.\n' + ADMIN };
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
