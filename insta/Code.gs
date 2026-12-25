/* 인스타그램 업무 계정 관리 (Google 시트에 붙이는 Apps Script)
   시트에 적은 글 가운데 「심의」 칸을 채우고 「승인」한 것만 정한 요일·시각에 올립니다.
   계정은 아이디(@이름)가 아니라 바뀌지 않는 숫자 ID로 구분하므로, 아이디를 바꿔도 그대로 동작합니다.
   토큰은 시트나 이 파일에 적지 않습니다. 메뉴로 연결하면 스크립트 속성에만 저장됩니다. */
// Meta 앱에는 두 가지 연결 방식이 있습니다. 새 앱은 fb(통합 로그인), 예전 앱은 ig(Instagram 로그인)이며 연결할 때 토큰을 보고 정합니다
const HOST = { fb: 'https://graph.facebook.com/v27.0/', ig: 'https://graph.instagram.com/v27.0/' };
const TZ = 'Asia/Seoul';
const POSTS = '게시 관리', CONF = '설정', STATS = '업무 계정 현황', LOG = '기록', DMS = 'DM 발송', TEMP = '인스타 게시용 임시';
const HEAD = ['승인', '예약 시각', '상태', '주제', '게시할 문구', '파일(드라이브 링크)', '심의', '게시 시각', '게시된 글', '안내', '번호', '작업', 'DM 단어', 'DM 문구'];
const C = { ok: 0, when: 1, state: 2, topic: 3, text: 4, files: 5, review: 6, posted: 7, result: 8, note: 9, key: 10, work: 11, word: 12, dm: 13 };
const ACCOUNT = '업무 계정', EXEMPT = '해당 없음';
const DEFAULTS = [['자동 게시', '켜짐'], ['게시 요일', '월,수,금'], ['하루 최대 게시 수', 1], ['게시 시작(시)', 19], ['게시 종료(시)', 21], ['자동 DM', '꺼짐']];
// 심의에서 문제가 되기 쉬운 표현과, 문구에 꼭 있어야 하는 말. 준법감시인의 안내에 맞춰 고치세요
const RISKY = /무조건|100\s*%|전액\s*보장|(업계|국내|전국)\s*(최고|최저|1위|유일)|받아\s*드(립|려|릴)|청구\s*대행|대신\s*청구|성공\s*보수|확정\s*수익|원금\s*보장|반드시\s*(지급|보장|받)|오늘까지만|마감\s*임박|최저가|무료\s*(상담|진단|점검)/;
const MUST = ['프라임약관본부심바', '상품설명서와 약관'];
// 자동 DM은 요청한 자료만 보냅니다. 상담·가입을 권하는 말은 막습니다
const PUSHY = /상담\s*(문의|신청|예약|가능|해\s*드|받)|가입\s*(문의|상담|하세요|권)|전화\s*주세요|견적/;
const STAT_HEAD = ['날짜', '종류', '주제', '도달', '저장', '공유', '저장·공유율', '좋아요', '댓글', '링크'];
const KIND = { IMAGE: '사진', VIDEO: '영상', CAROUSEL_ALBUM: '여러 장' };

// ───── 설치 · 메뉴

// 처음 한 번 이 함수를 골라 실행하세요. 시트를 만들고 자동 실행을 겁니다. 다시 실행해도 내용은 지워지지 않습니다.
function setup() {
  const ss = SpreadsheetApp.getActive();
  ss.setSpreadsheetTimeZone(TZ);
  const p = tab(POSTS, HEAD);
  p.getRange(1, 1, 1, HEAD.length).setValues([HEAD]).setFontWeight('bold');
  p.setFrozenRows(1);
  p.hideColumns(C.key + 1, 2);
  p.setColumnWidth(C.text + 1, 360);
  const c = tab(CONF, ['항목', '값', '안내']);
  const have = c.getDataRange().getValues().map(r => r[0]);
  DEFAULTS.concat([[ACCOUNT, '연결 전']]).filter(r => !have.includes(r[0])).forEach(r => c.appendRow(r.concat('')));
  tab(STATS, STAT_HEAD);
  tab(LOG, ['시각', '내용']);
  tab(DMS, ['시각', '댓글 번호', '주제', '결과']);
  ScriptApp.getProjectTriggers().filter(t => ['tick', 'daily', 'dmTick'].includes(t.getHandlerFunction())).forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('tick').timeBased().everyMinutes(10).create();
  ScriptApp.newTrigger('dmTick').timeBased().everyMinutes(1).create();
  ScriptApp.newTrigger('daily').timeBased().everyDays(1).atHour(6).create();
  log('설치 완료');
}

function onOpen() {
  SpreadsheetApp.getUi().createMenu('인스타 관리')
    .addItem('업무 계정 연결', 'connect')
    .addSeparator()
    .addItem('새 게시물 줄 추가', 'addPost')
    .addItem('연결 상태·현황 새로고침', 'refreshNow')
    .addToUi();
}

function connect() {
  const ui = SpreadsheetApp.getUi();
  const a = ui.prompt(ACCOUNT + ' 연결', 'Meta 앱 화면에서 만든 ' + ACCOUNT + '의 액세스 토큰을 붙여 넣으세요.', ui.ButtonSet.OK_CANCEL);
  if (a.getSelectedButton() !== ui.Button.OK) return;
  const token = a.getResponseText().trim();
  let me;
  try {
    const found = accounts(token);
    me = found.list[0];
    if (found.list.length > 1) {
      const q = ui.prompt('계정 고르기', '연결할 ' + ACCOUNT + '의 아이디를 적어 주세요.\n' + found.list.map(x => '@' + x.username).join('\n'), ui.ButtonSet.OK_CANCEL);
      if (q.getSelectedButton() !== ui.Button.OK) return;
      const name = q.getResponseText().trim().replace(/^@/, '').toLowerCase();
      me = found.list.find(x => x.username.toLowerCase() === name);
      if (!me) throw new Error('목록에 없는 아이디입니다.');
    }
    me.kind = found.kind;
  } catch (e) { ui.alert('연결하지 못했습니다.\n' + e.message); return; }
  const old = prop('biz.id');
  const warn = old && old !== me.id ? '\n\n주의: 지금 연결된 @' + prop('biz.name') + '과(와) 다른 계정입니다. 바꾸시겠습니까?' : '';
  if (ui.alert(ACCOUNT + ' 확인', '@' + me.username + ' 계정이 맞습니까? 승인한 글이 이 계정에 올라갑니다.' + warn, ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  setProp('biz.token', token); setProp('biz.at', Date.now()); setProp('biz.kind', me.kind); setProp('biz.id', me.id); setProp('biz.name', me.username);
  showAccount('연결됨');
  log(ACCOUNT + ' 연결: @' + me.username);
  ui.alert('@' + me.username + ' 연결을 마쳤습니다.');
}

function refreshNow() {
  const r = locked(() => { checkAccount(); stats(); return true; });
  SpreadsheetApp.getUi().alert(r ? '새로고침했습니다. 「' + CONF + '」와 「' + STATS + '」를 확인하세요.' : '다른 작업이 진행 중입니다. 잠시 후 다시 눌러 주세요.');
}

function addPost() {
  const s = sheet(POSTS), row = blank();
  row[C.state] = '대기'; row[C.key] = 'new-' + Utilities.getUuid();
  append([row]);
  s.getRange(s.getLastRow(), C.text + 1).activate();
}

// ───── 자동 실행

function tick() { locked(() => { publishNext(); setProp('dm.on', dmRows().length ? 1 : 0); }); }

// 1분마다 댓글을 확인합니다. 구글의 하루 실행 시간 한도(90분)를 아끼려고, 보낼 글이 없으면 바로 끝내고 새벽에는 5분마다만 봅니다
function dmTick() {
  if (prop('dm.on') !== '1') return;
  if (Number(Utilities.formatDate(new Date(), TZ, 'H')) < 7 && new Date().getMinutes() % 5) return;
  locked(sendDms);
}

function daily() {
  const ran = locked(() => {
    checkAccount();
    [stats, sweepTemp, weekly].forEach(f => { try { f(); } catch (e) { alertMe('자동 작업 실패', e.message); } });
    return true;
  }, 240000); // 진행 중인 게시가 끝나기를 기다립니다
  if (!ran) alertMe('자동 작업 건너뜀', '다른 작업이 오래 걸려 오늘 아침 새로고침을 건너뛰었습니다. 내일 다시 실행됩니다.');
}

function locked(fn, wait) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(wait || 1000)) return null;
  try { return fn(); } finally { lock.releaseLock(); }
}

// ───── 계정 확인 · 토큰 연장

function checkAccount() {
  if (!prop('biz.token')) return;
  try {
    // ig 토큰은 60일이면 끝나므로 일주일마다 연장합니다. fb 토큰의 기한은 Meta 앱 설정에서 정하며 여기서 연장하지 않습니다
    if (prop('biz.kind') !== 'fb' && Date.now() - Number(prop('biz.at')) > 7 * 864e5) {
      const j = fetchJson('https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token&access_token=' + encodeURIComponent(prop('biz.token')), {});
      setProp('biz.token', j.access_token); setProp('biz.at', Date.now());
    }
    verify();
    showAccount('연결됨');
  } catch (e) {
    showAccount('확인 필요: ' + e.message);
    alertMe(ACCOUNT + ' 연결 확인 필요', e.message + '\n\n시트 메뉴 「인스타 관리」에서 ' + ACCOUNT + '을 다시 연결해 주세요.');
  }
}

// 숫자 ID가 처음 연결한 계정과 같은지 확인하고, 아이디가 바뀌었으면 표시만 새로 고칩니다
function verify() {
  const old = prop('biz.name'), me = api(prop('biz.id') + '?fields=id,username');
  if (!me.username) throw new Error('처음 연결한 계정을 찾지 못했습니다.');
  if (me.username !== old) {
    setProp('biz.name', me.username);
    showAccount('연결됨');
    log(ACCOUNT + ' 아이디 변경 확인: @' + old + ' → @' + me.username + ' (연결 유지)');
  }
}

// 토큰으로 쓸 수 있는 인스타그램 계정을 찾습니다. 새 방식으로 먼저 묻고, 안 되면 예전 방식으로 묻습니다
function accounts(token) {
  const ask = (kind, path) => fetchJson(HOST[kind] + path, { headers: { Authorization: 'Bearer ' + token } });
  let list, first;
  try { list = ask('fb', 'me/assigned_instagram_accounts?fields=id,username').data || []; }
  catch (e) { if (e.retry) throw e; first = e; }
  if (list) {
    if (!list.length) throw new Error('이 토큰에 연결된 인스타그램 계정이 없습니다. 토큰을 만들 때 업무 계정을 골랐는지 확인해 주세요.');
    return { kind: 'fb', list: list.map(x => ({ id: String(x.id), username: x.username })) };
  }
  try { const j = ask('ig', 'me?fields=user_id,username'); return { kind: 'ig', list: [{ id: String(j.user_id), username: j.username }] }; }
  catch (e) { throw e.retry ? e : new Error(e.message + ' / ' + first.message); }
}

function showAccount(note) {
  const s = sheet(CONF), i = s.getDataRange().getValues().findIndex(r => r[0] === ACCOUNT);
  if (i >= 0) s.getRange(i + 1, 2, 1, 2).setValues([[text('@' + prop('biz.name')), text(note)]]);
}

// ───── 업무 계정에 올리기

function publishNext() {
  if (!prop('biz.token') || conf('자동 게시') !== '켜짐') return;
  const r = pick(new Date());
  if (!r) return;
  const key = r[C.key];
  let w = r[C.work] ? JSON.parse(r[C.work]) : { at: Date.now(), tries: 0 };
  const keep = () => save(key, { state: '게시 중', note: '', work: JSON.stringify(w) });
  const end = patch => { trash(w.temp); save(key, Object.assign({ work: '' }, patch)); };
  try {
    if (r[C.ok] !== true) { // 처리 중에 승인을 취소한 글. 이미 올라갔는지만 확인합니다
      if (w.c && status(w.c).code === 'PUBLISHED') end({ state: '완료', posted: new Date() });
      else end({ state: '대기', note: '승인 취소로 게시를 멈췄습니다.' });
      return;
    }
    verify();
    check(r);
    const me = prop('biz.id') + '/', until = Date.now() + 90000;
    if (!w.c) {
      if (!w.kids) {
        const list = sources(r, w, keep), caption = finalText(r);
        if (list.length > 20) throw new Error('한 글에 사진·영상은 20개까지 올릴 수 있습니다.');
        if (list.length === 1) {
          const m = list[0];
          w.c = api(me + 'media', Object.assign({ caption }, m.video ? { media_type: 'REELS', video_url: m.url } : { image_url: m.url })).id;
        } else {
          w.kids = list.map(m => api(me + 'media', Object.assign({ is_carousel_item: 'true' }, m.video ? { media_type: 'VIDEO', video_url: m.url } : { image_url: m.url })).id);
        }
        keep();
      }
      if (!w.c) {
        if (!w.kids.every(id => ready(id, until))) return waiting(w);
        w.c = api(me + 'media', { media_type: 'CAROUSEL', children: w.kids.join(','), caption: finalText(r) }).id;
        keep();
      }
    }
    const st = ready(w.c, until);
    if (!st) return waiting(w);
    if (st === 'PUBLISHED') return end({ state: '완료', posted: new Date(), note: '' }); // 지난번에 올라갔지만 응답을 못 받은 경우
    if ((find(key) || [])[C.ok] !== true) return; // 올리기 직전 승인 재확인. 정리는 다음 실행에서 합니다
    w.sent = true; keep();
    const id = api(me + 'media_publish', { creation_id: w.c }).id;
    end({ state: '완료', posted: new Date(), note: '' });
    try { save(key, { result: api(id + '?fields=permalink').permalink }); } catch (e) {}
    log('업무 계정에 게시: ' + (r[C.topic] || r[C.text].slice(0, 30)));
  } catch (e) {
    if (e.auth) { save(key, { note: '업무 계정을 다시 연결해 주세요.' }); alertMe('계정 다시 연결 필요', e.message); return; }
    if (e.retry && ++w.tries < 12) { keep(); save(key, { note: '잠시 후 다시 시도합니다: ' + e.message }); return; }
    end({ ok: false, state: '실패', note: e.message + (w.sent ? ' (이미 올라갔을 수 있으니 인스타그램을 먼저 확인하세요. 없을 때만 승인을 다시 체크하세요)' : ' (고친 뒤 승인을 다시 체크하면 재시도합니다)') });
    alertMe('게시 실패', (r[C.text].slice(0, 60) || '(문구 없음)') + '\n' + e.message);
  }
}

// 처리 중인 글 → 예약 시각이 된 글 → 예약 없이 승인한 글(요일·시간대·하루 한도 적용) 순서로 하나만 고릅니다
function pick(now) {
  const all = rows(), going = all.find(r => r[C.state] === '게시 중');
  if (going) return going;
  const ok = all.filter(r => r[C.ok] === true && r[C.state] !== '완료');
  const bad = ok.find(r => r[C.when] && !(r[C.when] instanceof Date));
  if (bad && bad[C.key]) save(bad[C.key], { ok: false, state: '실패', note: '예약 시각을 2027-01-05 14:00처럼 적어 주세요.' });
  const due = ok.filter(r => r[C.when] instanceof Date && r[C.when] <= now).sort((a, b) => a[C.when] - b[C.when])[0];
  if (due) return due;
  const free = ok.find(r => !r[C.when]);
  if (!free) return null;
  if (!String(conf('게시 요일')).includes('일월화수목금토'[Utilities.formatDate(now, TZ, 'u') % 7])) return null;
  const h = Number(Utilities.formatDate(now, TZ, 'H')), done = all.map(r => r[C.posted]).filter(d => d instanceof Date);
  if (h < num('게시 시작(시)') || h >= num('게시 종료(시)')) return null;
  if (done.filter(d => day(d) === day(now)).length >= num('하루 최대 게시 수')) return null;
  return free;
}

// 심의필 번호가 문구에 없으면 맨 아래에 붙입니다
function finalText(r) {
  const v = r[C.review].trim();
  return v === EXEMPT || r[C.text].includes(v) ? r[C.text] : r[C.text] + '\n\n' + v;
}

// 「심의」 칸의 「유효기간」 뒤에 적힌 마지막 날짜(끝나는 날)
function expiry(v) {
  const m = [...(String(v).split('유효기간')[1] || '').matchAll(/(\d{4})\s*[.\-\/년]\s*(\d{1,2})\s*[.\-\/월]\s*(\d{1,2})/g)].pop();
  return m ? m[1] + '-' + m[2].padStart(2, '0') + '-' + m[3].padStart(2, '0') : '';
}

function check(r) {
  if (!r[C.review].trim()) throw new Error('「심의」 칸이 비어 있습니다. 심의필 번호를 적거나, 심의 대상이 아님을 확인했다면 「' + EXEMPT + '」이라고 적어 주세요.');
  if (r[C.review].trim() !== EXEMPT) {
    const end = expiry(r[C.review]);
    if (!end) throw new Error('「심의」 칸에 유효기간도 적어 주세요. 예: 준법감시인 심의필 제2027-1호 (유효기간 2027.1.5~2028.1.4)');
    if (end < day(new Date())) throw new Error('심의 유효기간이 ' + end + '에 끝났습니다. 다시 심의를 받아 주세요.');
  }
  const t = finalText(r), risky = t.match(RISKY), miss = r[C.review].trim() === EXEMPT ? [] : MUST.filter(v => !t.includes(v));
  if (risky) throw new Error('심의에서 문제가 될 수 있는 표현이 있습니다: 「' + risky[0] + '」');
  if (miss.length) throw new Error('문구에 꼭 있어야 하는 말이 없습니다: ' + miss.join(', '));
  const word = r[C.word].trim(), dm = r[C.dm].trim();
  if (!word !== !dm) throw new Error('「DM 단어」와 「DM 문구」는 함께 채우거나 함께 비워 주세요.');
  if (!dm && /DM으로\s*보내/.test(t)) throw new Error('문구에서 DM을 약속했는데 「DM 단어」와 「DM 문구」가 비어 있습니다.');
  if (dm) {
    const bad = dm.match(RISKY) || dm.match(PUSHY);
    if (bad) throw new Error('DM 문구에 쓰면 안 되는 표현이 있습니다: 「' + bad[0] + '」');
    if (!/https:\/\/\S+/.test(dm)) throw new Error('DM 문구에 자료 링크를 넣어 주세요.');
    if (!t.includes(word)) throw new Error('게시할 문구에 DM 단어 「' + word + '」이(가) 없습니다.');
    if (encodeURIComponent(dm).replace(/%../g, 'x').length > 1000) throw new Error('DM 문구가 너무 깁니다. 한글 300자 안으로 줄여 주세요.');
  }
  if (t.length > 2200) throw new Error('문구가 ' + t.length + '자입니다. 2,200자까지 올릴 수 있습니다.');
  if ((t.match(/#[^\s#]+/g) || []).length > 30) throw new Error('해시태그는 30개까지 쓸 수 있습니다.');
}

// ───── 댓글을 남긴 사람에게 자료 보내기 (댓글 하나에 한 번, 7일 안에만 가능)

function dmRows() {
  if (!prop('biz.token') || conf('자동 DM') !== '켜짐') return [];
  return rows().filter(r => {
    if (r[C.state] !== '완료' || r[C.ok] !== true || !r[C.result] || !r[C.word].trim()) return false;
    try { check(r); return true; } catch (e) { return false; } // 심의 유효기간이 지났거나 문구가 기준에 맞지 않으면 보내지 않습니다
  });
}

function sendDms() {
  const live = dmRows();
  if (!live.length) return;
  const seen = JSON.parse(prop('dm.seen') || '{}'), next = {}, full = new Date().getMinutes() % 30 === 0, until = Date.now() + 60000;
  let sent = null;
  try {
    const media = api(prop('biz.id') + '/media?limit=50&fields=id,permalink,comments_count').data || [];
    for (const r of live) {
      const m = media.find(x => x.permalink === r[C.result]), n = m && m.comments_count || 0;
      if (!n) continue;
      if (seen[m.id] === n && !full) { next[m.id] = n; continue; } // 댓글 수가 그대로면 건너뜁니다
      if (!sent) sent = new Set(sheet(DMS).getDataRange().getValues().map(x => String(x[1])));
      const list = comments(m.id);
      if (!list.length) warnOnce('댓글 내용을 읽지 못했습니다', '댓글이 있는데 내용이 보이지 않습니다. Meta 앱이 「게시」 상태인지, 토큰에 댓글 권한(이름이 manage_comments로 끝남)이 있는지 확인해 주세요. 숨기거나 지운 댓글만 있을 때도 이 메일이 올 수 있습니다.');
      const todo = list.filter(c => !sent.has(c.id) && wants(c, r[C.word]));
      for (const c of todo) {
        if (Date.now() > until) return setProp('dm.seen', JSON.stringify(next));
        let note = '보냄';
        try { sendDm(c.id, r[C.dm].trim()); }
        catch (e) { if (e.auth || e.retry || [3, 10, 200].includes(e.code)) throw e; note = '실패: ' + e.message; }
        sent.add(c.id);
        sheet(DMS).appendRow([new Date(), text(c.id), text(r[C.topic]), text(note)]);
      }
      next[m.id] = n;
    }
    setProp('dm.seen', JSON.stringify(next));
  } catch (e) {
    if (!e.retry) warnOnce('자동 DM을 보내지 못했습니다', e.message + '\n\n토큰에 댓글과 메시지 권한(이름이 manage_comments, manage_messages로 끝남)이 있는지, 인스타그램 앱 설정에서 「메시지 액세스 허용」이 켜져 있는지 확인하고, 모두 맞다면 Meta 앱 검수가 필요한지 확인해 주세요. 그동안 댓글에는 직접 답해 주세요.');
  }
}

function comments(id) {
  let out = [], after = '';
  for (let i = 0; i < 10; i++) {
    const j = api(id + '/comments?limit=50&fields=id,text,timestamp,from' + (after ? '&after=' + encodeURIComponent(after) : ''));
    out = out.concat(j.data || []);
    after = j.paging && j.paging.next && j.paging.cursors ? j.paging.cursors.after : '';
    if (!after) break;
  }
  return out;
}

// 단어가 든 짧은 댓글만 요청으로 봅니다. 긴 댓글은 질문일 수 있어 직접 답하도록 남겨 둡니다
function wants(c, word) {
  const t = String(c.text || '').replace(/\s/g, ''), at = new Date(String(c.timestamp).replace(/([+-]\d\d)(\d\d)$/, '$1:$2'));
  return t.length <= 40 && t.includes(word.replace(/\s/g, '')) && !(c.from && (String(c.from.id) === prop('biz.id') || c.from.username === prop('biz.name'))) && Date.now() - at < 6.9 * 864e5;
}

function sendDm(id, msg) {
  return fetchJson(base() + prop('biz.id') + '/messages', { method: 'post', contentType: 'application/json', headers: { Authorization: 'Bearer ' + prop('biz.token') },
    payload: JSON.stringify({ recipient: { comment_id: id }, message: { text: msg } }) });
}

function warnOnce(title, body) { if (prop('dm.warn') !== day(new Date())) { setProp('dm.warn', day(new Date())); alertMe(title, body); } }

function sources(r, w, keep) {
  const ids = (r[C.files].match(/[-\w]{25,}/g) || []).filter((x, i, a) => a.indexOf(x) === i);
  if (!ids.length) throw new Error('「파일」 칸에 구글 드라이브 파일 링크를 넣어 주세요.');
  // 인스타그램이 파일을 가져가려면 공개 주소가 필요해, 복사본만 잠깐 공개하고 게시가 끝나면 지웁니다
  const dir = folder(TEMP);
  trash(w.temp); w.temp = [];
  return ids.map(id => {
    const f = DriveApp.getFileById(id), type = f.getMimeType(), video = /^video\//.test(type);
    if (!video && !/^image\/(jpeg|png|gif|bmp)$/.test(type)) throw new Error(f.getName() + ': JPG·PNG 사진이나 MP4 영상만 올릴 수 있습니다.');
    if (f.getSize() > (video ? 95 : 8) * 1048576) throw new Error(f.getName() + ': 사진은 8MB, 영상은 95MB까지 올릴 수 있습니다.');
    const copy = video ? f.makeCopy('임시.mp4', dir) : dir.createFile(f.getBlob().getAs('image/jpeg').setName('임시.jpg'));
    w.temp.push(copy.getId()); keep();
    copy.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    return { video, url: video ? 'https://drive.google.com/uc?export=download&id=' + copy.getId() : 'https://lh3.googleusercontent.com/d/' + copy.getId() };
  });
}

function status(id) { const j = api(id + '?fields=status_code,status'); return { code: j.status_code, text: j.status || '' }; }

function ready(id, until) {
  for (;;) {
    const s = status(id);
    if (s.code === 'FINISHED' || s.code === 'PUBLISHED') return s.code;
    if (s.code !== 'IN_PROGRESS') throw new Error('인스타그램이 파일을 처리하지 못했습니다. ' + (s.text || s.code));
    if (Date.now() > until) return '';
    Utilities.sleep(5000);
  }
}

function waiting(w) { if (Date.now() - w.at > 2 * 36e5) throw new Error('인스타그램의 파일 처리가 2시간 넘게 끝나지 않았습니다.'); }

function trash(ids) { (ids || []).forEach(id => { try { const f = DriveApp.getFileById(id); f.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE); f.setTrashed(true); } catch (e) {} }); }

function sweepTemp() {
  const it = folder(TEMP).getFiles(), old = [];
  while (it.hasNext()) { const f = it.next(); if (Date.now() - f.getDateCreated() > 864e5) old.push(f.getId()); }
  trash(old);
}

// ───── 업무 계정 현황 (최근 50건)

function stats() {
  if (!prop('biz.token')) return;
  const topics = {}, s = sheet(STATS);
  rows().forEach(r => { if (r[C.result]) topics[r[C.result]] = r[C.topic]; });
  let blocked = '';
  const list = (api(prop('biz.id') + '/media?limit=50&fields=id,media_type,caption,permalink,timestamp,like_count,comments_count').data || []).map((m, i) => {
    const v = {};
    // 도달·저장·공유는 글마다 따로 물어봅니다. 권한이 없으면 나머지 칸만 채웁니다
    if (i < 30 && !blocked) try {
      (api(m.id + '/insights?metric=reach,saved,shares').data || []).forEach(d => { v[d.name] = d.values && d.values[0] ? d.values[0].value : ''; });
    } catch (e) { if (e.auth) throw e; if (e.retry || [10, 200].includes(e.code)) blocked = e.message; }
    const cell = x => x === undefined ? '' : x;
    return [new Date(m.timestamp.replace(/([+-]\d\d)(\d\d)$/, '$1:$2')), KIND[m.media_type] || m.media_type, text(topics[m.permalink] || (m.caption || '').split('\n')[0].slice(0, 60)),
      cell(v.reach), cell(v.saved), cell(v.shares), v.reach ? ((v.saved || 0) + (v.shares || 0)) / v.reach : '', cell(m.like_count), m.comments_count || 0, m.permalink || ''];
  });
  const n = STAT_HEAD.length;
  if (s.getLastRow() > 1) s.getRange(2, 1, s.getLastRow() - 1, n).clearContent();
  s.getRange(1, 1, 1, n).setValues([STAT_HEAD]).setFontWeight('bold');
  if (list.length) { s.getRange(2, 1, list.length, n).setValues(list); s.getRange(2, 7, list.length, 1).setNumberFormat('0.0%'); }
  if (blocked) log('도달·저장·공유 수를 받지 못했습니다. Meta 앱에 통계 권한(이름이 manage_insights로 끝남)을 추가하고 토큰을 새로 만들어 주세요. ' + blocked);
}

// 월요일 아침에 남은 글과, 저장·공유가 많이 된 주제를 메일로 알립니다
function weekly() {
  if (!prop('biz.token') || Utilities.formatDate(new Date(), TZ, 'u') !== '1') return;
  const wait = rows().filter(r => r[C.state] !== '완료' && (r[C.text] || r[C.topic])), s = sheet(STATS), n = s.getLastRow() - 1;
  const all = n > 0 ? s.getRange(2, 1, n, STAT_HEAD.length).getValues() : [];
  const line = r => '- ' + r[2] + ' / 도달 ' + r[3] + ' · 저장 ' + r[4] + ' · 공유 ' + r[5] + ' · 좋아요 ' + r[7] + ' · 댓글 ' + r[8];
  const show = a => a.length ? a.map(line).join('\n') : '- 아직 없음';
  const best = all.filter(r => r[3] >= 30 && r[6] !== '').sort((a, b) => b[6] - a[6]).slice(0, 3); // 도달이 너무 적은 글은 비율이 크게 흔들려 뺍니다
  const count = f => wait.filter(f).length + '건\n', reviewed = r => !!r[C.review].trim();
  const soon = day(new Date(Date.now() + 30 * 864e5));
  const old = rows().filter(r => r[C.state] === '완료' && r[C.ok] === true && expiry(r[C.review]) && expiry(r[C.review]) <= soon);
  if (old.length) alertMe('심의 유효기간 확인 필요', '유효기간이 지났거나 30일 안에 끝나는 글입니다. 끝나기 전에 다시 심의를 받거나 인스타그램에서 보관 처리하세요.\n글을 내렸다면 시트에서 그 줄의 「승인」을 풀어 주세요. 더 알리지 않습니다.\n\n' +
    old.map(r => '- ' + expiry(r[C.review]) + ' / ' + (r[C.topic] || r[C.text].slice(0, 30)) + ' ' + r[C.result]).join('\n'));
  alertMe('이번 주 게시 계획', '올라갈 글(승인됨): ' + count(r => reviewed(r) && r[C.ok] === true) + '심의 대기: ' + count(r => !reviewed(r)) + '승인 대기: ' + count(r => reviewed(r) && r[C.ok] !== true) +
    '\n최근 글\n' + show(all.slice(0, 3)) + '\n\n본 사람 대비 저장·공유가 많은 글 (비슷한 주제를 늘려 보세요)\n' + show(best));
}

// ───── 공용

function base() { return HOST[prop('biz.kind') === 'fb' ? 'fb' : 'ig']; }

function api(path, post) {
  return fetchJson(base() + path, Object.assign({ headers: { Authorization: 'Bearer ' + prop('biz.token') } }, post ? { method: 'post', payload: post } : {}));
}

function fetchJson(url, opt) {
  let r, j;
  try { r = UrlFetchApp.fetch(url, Object.assign({ muteHttpExceptions: true }, opt)); }
  catch (e) { throw Object.assign(new Error('인스타그램에 연결하지 못했습니다.'), { retry: true }); } // 원래 오류에는 토큰이 든 주소가 섞일 수 있어 버립니다
  try { j = JSON.parse(r.getContentText()); } catch (e) { j = {}; }
  if (r.getResponseCode() < 300 && !j.error) return j;
  const x = j.error || {}, code = Number(x.code);
  const e = new Error((x.error_user_msg || x.message || '인스타그램 오류') + ' (' + (x.code || r.getResponseCode()) + ')');
  e.code = code;
  e.auth = code === 190;
  e.retry = !e.auth && (r.getResponseCode() >= 500 || x.is_transient === true || [1, 2, 4, 17, 32, 613, 9007].includes(code));
  throw e;
}

function prop(k) { return PropertiesService.getScriptProperties().getProperty(k); }
function setProp(k, v) { PropertiesService.getScriptProperties().setProperty(k, String(v)); }
function day(d) { return Utilities.formatDate(d, TZ, 'yyyy-MM-dd'); }
function sheet(n) { const s = SpreadsheetApp.getActive().getSheetByName(n); if (!s) throw new Error('setup을 먼저 실행해 주세요.'); return s; }
function tab(n, head) {
  const ss = SpreadsheetApp.getActive(), s = ss.getSheetByName(n) || ss.insertSheet(n);
  if (!s.getLastRow()) s.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold');
  return s;
}
function conf(k) { const r = sheet(CONF).getDataRange().getValues().find(x => x[0] === k); return r ? r[1] : ''; }
function num(k) { const v = conf(k); return v === '' || isNaN(v) ? DEFAULTS.find(d => d[0] === k)[1] : Number(v); }
function text(v) { return v === '' ? '' : "'" + v; } // 앞의 작은따옴표는 시트가 수식·숫자로 바꾸지 않게 합니다(화면에는 안 보임)
function blank() { const r = HEAD.map(() => ''); r[C.ok] = false; return r; }

function rows() {
  const s = sheet(POSTS), n = s.getLastRow() - 1;
  if (n < 1) return [];
  const all = s.getRange(2, 1, n, HEAD.length).getValues();
  all.forEach((r, i) => {
    [C.topic, C.text, C.files, C.review, C.key, C.work, C.word, C.dm].forEach(c => { r[c] = String(r[c]); });
    if (!r[C.key] && r[C.ok] === true) { r[C.key] = 'new-' + Utilities.getUuid(); s.getRange(i + 2, C.key + 1).setValue(r[C.key]); } // 직접 적어 넣은 줄
  });
  return all;
}
function find(key) { return rows().find(r => r[C.key] === key); }
function append(list) {
  if (!list.length) return;
  const s = sheet(POSTS), at = s.getLastRow() + 1;
  if (s.getMaxRows() < at + list.length) s.insertRowsAfter(s.getMaxRows(), at + list.length - s.getMaxRows());
  s.getRange(at, 1, list.length, HEAD.length).setValues(list.map(r => r.map((v, i) => i === C.key ? text(v) : v)));
  s.getRange(at, C.ok + 1, list.length, 1).insertCheckboxes();
  [C.when, C.posted].forEach(c => s.getRange(at, c + 1, list.length, 1).setNumberFormat('yyyy-mm-dd hh:mm'));
}
// 도중에 시트를 정렬하거나 줄을 옮겨도 맞는 줄에 쓰도록, 쓸 때마다 번호로 줄을 다시 찾습니다
function save(key, patch) {
  const s = sheet(POSTS), n = s.getLastRow() - 1;
  if (n < 1) return;
  const i = s.getRange(2, C.key + 1, n, 1).getValues().findIndex(r => String(r[0]) === key);
  if (i < 0) return;
  Object.keys(patch).forEach(k => s.getRange(i + 2, C[k] + 1).setValue(k === 'note' || k === 'work' ? text(patch[k]) : patch[k]));
}
function folder(name) {
  const box = DriveApp.getRootFolder(), it = box.getFoldersByName(name);
  return it.hasNext() ? it.next() : box.createFolder(name);
}
function log(m) { const s = sheet(LOG); s.appendRow([new Date(), text(m)]); if (s.getLastRow() > 1000) s.deleteRows(2, 200); }
// 같은 제목의 알림 메일은 하루 한 번만 보냅니다
function alertMe(title, body) {
  log(title + ': ' + body);
  const k = 'mail.' + title, today = day(new Date());
  if (prop(k) === today) return;
  setProp(k, today);
  MailApp.sendEmail(Session.getEffectiveUser().getEmail(), '[인스타 관리] ' + title, body + '\n\n' + SpreadsheetApp.getActive().getUrl());
}
