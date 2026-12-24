/* 간병인 청구양식(care.html) → PDF 첨부 메일 발송 (Google Apps Script)
   받는 주소는 여기 고정되어 있어, 이 주소를 아는 사람도 다른 곳으로 메일을 보낼 수 없습니다. */
const TO = 'insu.law.sw0410@gmail.com';
const MAX_BASE64 = 14 * 1024 * 1024; // PDF 약 10MB
const LIMIT = 20;                    // 10분 동안 받을 최대 건수

function doPost(e) {
  try {
    const d = JSON.parse(e.postData.contents);
    if (d.website) return reply({ ok: true }); // 자동 프로그램이 숨은 칸을 채운 경우
    if (typeof d.pdf !== 'string' || d.pdf.length > MAX_BASE64 || d.pdf.indexOf('JVBERi0') !== 0) return reply({ ok: false, error: 'pdf' });
    if (!allow()) return reply({ ok: false, error: 'busy' });
    const clean = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, n);
    const info = d.info || {};
    const keys = ['간병인', '연락처', '환자', '관계', '병원', '간병기간', '간병료'];
    const name = clean(d.name, 100).replace(/[\\/:*?"<>|]/g, '') || '간병인청구.pdf';
    MailApp.sendEmail({
      to: TO,
      subject: '[간병인 청구 신청] ' + clean(info['간병인'], 20) + ' / 환자 ' + clean(info['환자'], 20),
      body: keys.map(k => k + ': ' + clean(info[k], 100)).join('\n') +
        '\n\n첨부 서류는 신청자가 직접 작성한 것으로 아직 도장이 없습니다.\n인트로컴퍼니 대표자가 재직·간병 사실을 확인한 뒤 날인해 주세요.',
      name: '간병인 청구양식',
      attachments: [Utilities.newBlob(Utilities.base64Decode(d.pdf), 'application/pdf', name)],
    });
    return reply({ ok: true });
  } catch (err) {
    console.error(err);
    return reply({ ok: false, error: 'server' });
  }
}

function allow() {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const cache = CacheService.getScriptCache(), key = 'n' + Math.floor(Date.now() / 600000), n = Number(cache.get(key) || 0);
    if (n >= LIMIT) return false;
    cache.put(key, String(n + 1), 900);
    return true;
  } finally { lock.releaseLock(); }
}

function reply(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

// 편집기에서 한 번 실행해 메일 권한을 허용하고, 시험 메일이 오는지 확인하세요.
function test() { MailApp.sendEmail(TO, '간병인 청구양식 시험 메일', '메일 발송 권한이 정상입니다.'); }
