/* 인스타그램 관리 (Google 시트에 붙이는 Apps Script)
   원본 계정의 게시물을 전부 가져와 내 드라이브에 백업하고, 시트에서 「승인」한 것만 업무 계정에 올립니다.
   계정은 아이디(@이름)가 아니라 바뀌지 않는 숫자 ID로 구분하므로, 아이디를 바꿔도 그대로 동작합니다.
   토큰은 시트나 이 파일에 적지 않습니다. 메뉴로 연결하면 스크립트 속성에만 저장됩니다. */
const API = 'https://graph.instagram.com/v27.0/';
const TZ = 'Asia/Seoul';
const POSTS = '게시 관리', CONF = '설정', STATS = '업무 계정 현황', LOG = '기록';
const HEAD = ['승인', '예약 시각', '상태', '종류', '원본 날짜', '게시할 문구', '새 파일(드라이브 링크)', '원본 보기', '백업 폴더', '게시 시각', '게시된 글', '안내', '번호', '작업'];
const C = { ok: 0, when: 1, state: 2, type: 3, date: 4, text: 5, files: 6, link: 7, backup: 8, posted: 9, result: 10, note: 11, key: 12, work: 13 };
const ROLE = { src: '원본 계정', biz: '업무 계정' };
const DEFAULTS = [['자동 게시', '켜짐'], ['하루 최대 게시 수', 3], ['게시 간격(시간)', 3], ['게시 시작(시)', 9], ['게시 종료(시)', 21]];
const KIND = { IMAGE: '사진', VIDEO: '영상', CAROUSEL_ALBUM: '여러 장' };

// ───── 설치 · 메뉴

// 처음 한 번 이 함수를 골라 실행하세요. 시트를 만들고 자동 실행을 겁니다. 다시 실행해도 내용은 지워지지 않습니다.
function setup() {
  const ss = SpreadsheetApp.getActive();
  ss.setSpreadsheetTimeZone(TZ);
  const p = tab(POSTS, HEAD);
  p.setFrozenRows(1);
  p.hideColumns(C.key + 1, 2);
  p.setColumnWidth(C.text + 1, 360);
  const c = tab(CONF, ['항목', '값', '안내']);
  const have = c.getDataRange().getValues().map(r => r[0]);
  DEFAULTS.concat([[ROLE.src, '연결 전'], [ROLE.biz, '연결 전']]).filter(r => !have.includes(r[0])).forEach(r => c.appendRow(r.concat('')));
  tab(STATS, ['날짜', '종류', '문구', '좋아요', '댓글', '링크']);
  tab(LOG, ['시각', '내용']);
  ScriptApp.getProjectTriggers().filter(t => ['tick', 'daily'].includes(t.getHandlerFunction())).forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('tick').timeBased().everyMinutes(10).create();
  ScriptApp.newTrigger('daily').timeBased().everyDays(1).atHour(6).create();
  log('설치 완료');
}

function onOpen() {
  SpreadsheetApp.getUi().createMenu('인스타 관리')
    .addItem('1. 원본 계정 연결', 'connectSource')
    .addItem('2. 업무 계정 연결', 'connectBusiness')
    .addItem('3. 원본 게시물 모두 가져오기', 'collectNow')
    .addSeparator()
    .addItem('새 게시물 줄 추가', 'addPost')
    .addItem('연결 상태·현황 새로고침', 'refreshNow')
    .addToUi();
}

function connectSource() { connect('src'); }
function connectBusiness() { connect('biz'); }

function connect(role) {
  const ui = SpreadsheetApp.getUi(), name = ROLE[role];
  const a = ui.prompt(name + ' 연결', 'Meta 앱 화면에서 만든 ' + name + '의 액세스 토큰을 붙여 넣으세요.', ui.ButtonSet.OK_CANCEL);
  if (a.getSelectedButton() !== ui.Button.OK) return;
  const token = a.getResponseText().trim();
  let me;
  try { me = whoami(token); } catch (e) { ui.alert('연결하지 못했습니다.\n' + e.message); return; }
  const other = prop((role === 'src' ? 'biz' : 'src') + '.id'), old = prop(role + '.id');
  if (me.id === other) { ui.alert('@' + me.username + '은(는) 이미 ' + ROLE[role === 'src' ? 'biz' : 'src'] + '으로 연결돼 있습니다. 다른 계정의 토큰을 넣어 주세요.'); return; }
  const warn = old && old !== me.id ? '\n\n주의: 지금 연결된 @' + prop(role + '.name') + '과(와) 다른 계정입니다. 바꾸시겠습니까?' : '';
  if (ui.alert(name + ' 확인', '@' + me.username + ' 계정이 맞습니까?' + warn, ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  setProp(role + '.token', token); setProp(role + '.at', Date.now()); setProp(role + '.id', me.id); setProp(role + '.name', me.username);
  showAccount(role, '연결됨');
  log(name + ' 연결: @' + me.username);
  ui.alert('@' + me.username + ' 연결을 마쳤습니다.');
}

function collectNow() {
  const n = locked(collect);
  SpreadsheetApp.getUi().alert(n === null ? '다른 작업이 진행 중입니다. 잠시 후 다시 눌러 주세요.' : '새로 가져온 게시물 ' + n + '건.\n사진·영상 백업은 10분마다 자동으로 이어집니다.');
}

function refreshNow() {
  const r = locked(() => { checkAccounts(); stats(); return true; });
  SpreadsheetApp.getUi().alert(r ? '새로고침했습니다. 「' + CONF + '」와 「' + STATS + '」를 확인하세요.' : '다른 작업이 진행 중입니다. 잠시 후 다시 눌러 주세요.');
}

function addPost() {
  const s = sheet(POSTS), row = blank();
  row[C.state] = '대기'; row[C.type] = '새 글'; row[C.key] = 'new-' + Utilities.getUuid();
  append([row]);
  s.getRange(s.getLastRow(), C.text + 1).activate();
}

// ───── 자동 실행

function tick() { locked(() => { const t = Date.now(); publishNext(); backup(t); }); }

function daily() {
  const ran = locked(() => {
    checkAccounts();
    [collect, stats, sweepTemp].forEach(f => { try { f(); } catch (e) { alertMe('자동 작업 실패', e.message); } });
    return true;
  }, 240000); // 진행 중인 게시·백업이 끝나기를 기다립니다
  if (!ran) alertMe('자동 작업 건너뜀', '다른 작업이 오래 걸려 오늘 아침 새로고침을 건너뛰었습니다. 내일 다시 실행됩니다.');
}

function locked(fn, wait) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(wait || 1000)) return null;
  try { return fn(); } finally { lock.releaseLock(); }
}

// ───── 계정 확인 · 토큰 연장

function checkAccounts() {
  ['src', 'biz'].forEach(role => {
    if (!prop(role + '.token')) return;
    try {
      // 토큰은 60일이면 끝나므로 일주일마다 연장합니다
      if (Date.now() - Number(prop(role + '.at')) > 7 * 864e5) {
        const j = fetchJson('https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token&access_token=' + encodeURIComponent(prop(role + '.token')), {});
        setProp(role + '.token', j.access_token); setProp(role + '.at', Date.now());
      }
      verify(role);
      showAccount(role, '연결됨');
    } catch (e) {
      showAccount(role, '확인 필요: ' + e.message);
      alertMe(ROLE[role] + ' 연결 확인 필요', e.message + '\n\n시트 메뉴 「인스타 관리」에서 ' + ROLE[role] + '을 다시 연결해 주세요.');
    }
  });
}

// 숫자 ID가 처음 연결한 계정과 같은지 확인하고, 아이디가 바뀌었으면 표시만 새로 고칩니다
function verify(role) {
  const me = whoami(prop(role + '.token')), old = prop(role + '.name');
  if (me.id !== prop(role + '.id')) throw new Error('처음 연결한 계정과 다른 계정입니다.');
  if (me.username !== old) {
    setProp(role + '.name', me.username);
    showAccount(role, '연결됨');
    log(ROLE[role] + ' 아이디 변경 확인: @' + old + ' → @' + me.username + ' (연결 유지)');
  }
}

function whoami(token) {
  const j = fetchJson(API + 'me?fields=user_id,username', { headers: { Authorization: 'Bearer ' + token } });
  return { id: String(j.user_id), username: j.username };
}

function showAccount(role, note) {
  const s = sheet(CONF), i = s.getDataRange().getValues().findIndex(r => r[0] === ROLE[role]);
  if (i >= 0) s.getRange(i + 1, 2, 1, 2).setValues([[text('@' + prop(role + '.name')), text(note)]]);
}

// ───── 가져오기 · 백업

function collect() {
  need('src');
  const have = new Set(rows().map(r => r[C.key])), found = [];
  let after = '';
  do {
    const j = api('src', 'me/media?limit=50&fields=id,media_type,caption,permalink,timestamp' + (after ? '&after=' + encodeURIComponent(after) : ''));
    (j.data || []).forEach(m => { if (!have.has(m.id)) { have.add(m.id); found.push(m); } });
    after = j.paging && j.paging.next && j.paging.cursors ? j.paging.cursors.after : '';
  } while (after);
  append(found.reverse().map(m => { // 오래된 글이 위로
    const r = blank();
    r[C.state] = '대기'; r[C.type] = KIND[m.media_type] || m.media_type; r[C.date] = new Date(m.timestamp.replace(/([+-]\d\d)(\d\d)$/, '$1:$2'));
    r[C.text] = m.caption || ''; r[C.link] = m.permalink || ''; r[C.key] = m.id;
    return r;
  }));
  if (found.length) log('원본 게시물 ' + found.length + '건 가져옴');
  return found.length;
}

// 무료 계정의 하루 자동 실행 시간(90분)을 다 쓰지 않도록 하루 45분까지만 백업합니다
function backup(started) {
  if (!prop('src.token')) return;
  const today = day(new Date()), used = JSON.parse(prop('backup') || '{}'), spent = used.day === today ? used.sec : 0;
  const t0 = Date.now(), todo = rows().filter(r => !r[C.backup] && /^\d+$/.test(r[C.key]));
  if (!todo.length || spent > 2700) return;
  for (const r of todo) {
    if (Date.now() - started > 180000) break;
    try { save(r[C.key], { backup: backupOne(r) }); }
    catch (e) {
      if (e.auth || e.retry) break;
      save(r[C.key], { backup: '백업 실패: ' + e.message });
    }
  }
  setProp('backup', JSON.stringify({ day: today, sec: spent + (Date.now() - t0) / 1000 }));
}

function backupOne(r) {
  const dir = folder(day(r[C.date]) + '_' + r[C.key], folder('인스타그램 백업')), miss = [];
  const put = (name, make) => { if (!dir.getFilesByName(name).hasNext()) dir.createFile(make().setName(name)); };
  if (r[C.text]) put('문구.txt', () => Utilities.newBlob(r[C.text], 'text/plain'));
  media(r[C.key]).forEach((m, i) => {
    const n = String(i + 1).padStart(2, '0'), video = m.media_type === 'VIDEO';
    const grab = (url, name) => put(name, () => {
      const res = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
      if (res.getResponseCode() >= 300) throw new Error('파일 받기 실패 (' + res.getResponseCode() + ')');
      return res.getBlob();
    });
    try { if (!m.media_url) throw new Error(); grab(m.media_url, n + (video ? '.mp4' : '.jpg')); }
    catch (e) {
      miss.push(n);
      if (m.thumbnail_url) try { grab(m.thumbnail_url, n + '_표지.jpg'); } catch (e2) {}
    }
  });
  if (miss.length) save(r[C.key], { note: '백업 못 한 파일: ' + miss.join(', ') + ' (저작권 음원이 든 영상, 50MB 초과 또는 일시 오류. 「백업 폴더」 칸을 지우면 다시 시도합니다)' });
  return dir.getUrl();
}

function media(id) {
  const f = 'media_type,media_url,thumbnail_url', j = api('src', id + '?fields=' + f + ',children{' + f + '}');
  return j.children ? j.children.data : [j];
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
    verify('biz');
    check(r);
    const me = prop('biz.id') + '/', until = Date.now() + 90000;
    if (!w.c) {
      if (!w.kids) {
        const list = sources(r, w, keep);
        if (list.length > 20) throw new Error('한 글에 사진·영상은 20개까지 올릴 수 있습니다.');
        if (list.length === 1) {
          const m = list[0];
          w.c = api('biz', me + 'media', Object.assign({ caption: r[C.text] }, m.video ? { media_type: 'REELS', video_url: m.url } : { image_url: m.url })).id;
        } else {
          w.kids = list.map(m => api('biz', me + 'media', Object.assign({ is_carousel_item: 'true' }, m.video ? { media_type: 'VIDEO', video_url: m.url } : { image_url: m.url })).id);
        }
        keep();
      }
      if (!w.c) {
        if (!w.kids.every(id => ready(id, until))) return waiting(w);
        w.c = api('biz', me + 'media', { media_type: 'CAROUSEL', children: w.kids.join(','), caption: r[C.text] }).id;
        keep();
      }
    }
    const st = ready(w.c, until);
    if (!st) return waiting(w);
    if (st === 'PUBLISHED') return end({ state: '완료', posted: new Date(), note: '' }); // 지난번에 올라갔지만 응답을 못 받은 경우
    if ((find(key) || [])[C.ok] !== true) return; // 올리기 직전 승인 재확인. 정리는 다음 실행에서 합니다
    w.sent = true; keep();
    const id = api('biz', me + 'media_publish', { creation_id: w.c }).id;
    end({ state: '완료', posted: new Date(), note: '' });
    try { save(key, { result: api('biz', id + '?fields=permalink').permalink }); } catch (e) {}
    log('업무 계정에 게시: ' + (r[C.link] || r[C.text].slice(0, 30)));
  } catch (e) {
    if (e.auth) { save(key, { note: '업무 계정 또는 원본 계정을 다시 연결해 주세요.' }); alertMe('계정 다시 연결 필요', e.message); return; }
    if (e.retry && ++w.tries < 12) { keep(); save(key, { note: '잠시 후 다시 시도합니다: ' + e.message }); return; }
    end({ ok: false, state: '실패', note: e.message + (w.sent ? ' (이미 올라갔을 수 있으니 인스타그램을 먼저 확인하세요. 없을 때만 승인을 다시 체크하세요)' : ' (고친 뒤 승인을 다시 체크하면 재시도합니다)') });
    alertMe('게시 실패', (r[C.text].slice(0, 60) || '(문구 없음)') + '\n' + e.message);
  }
}

// 처리 중인 글 → 예약 시각이 된 글 → 예약 없이 승인한 글(하루 한도·간격·시간대 적용) 순서로 하나만 고릅니다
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
  const h = Number(Utilities.formatDate(now, TZ, 'H')), done = all.map(r => r[C.posted]).filter(d => d instanceof Date);
  if (h < num('게시 시작(시)') || h >= num('게시 종료(시)')) return null;
  if (done.filter(d => day(d) === day(now)).length >= num('하루 최대 게시 수')) return null;
  if (done.some(d => now - d < num('게시 간격(시간)') * 36e5)) return null;
  return free;
}

function check(r) {
  const t = r[C.text];
  if (t.length > 2200) throw new Error('문구가 ' + t.length + '자입니다. 2,200자까지 올릴 수 있습니다.');
  if ((t.match(/#[^\s#]+/g) || []).length > 30) throw new Error('해시태그는 30개까지 쓸 수 있습니다.');
}

function sources(r, w, keep) {
  if (/^\d+$/.test(r[C.key])) return media(r[C.key]).map(m => {
    if (!m.media_url) throw new Error('인스타그램이 이 영상의 파일을 주지 않습니다(저작권 음원). 앱에서 직접 올려 주세요.');
    return { video: m.media_type === 'VIDEO', url: m.media_url };
  });
  const ids = (r[C.files].match(/[-\w]{25,}/g) || []).filter((x, i, a) => a.indexOf(x) === i);
  if (!ids.length) throw new Error('「새 파일」 칸에 구글 드라이브 파일 링크를 넣어 주세요.');
  // 인스타그램이 파일을 가져가려면 공개 주소가 필요해, 복사본만 잠깐 공개하고 게시가 끝나면 지웁니다
  const dir = folder('게시용 임시', folder('인스타그램 백업'));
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

function status(id) { const j = api('biz', id + '?fields=status_code,status'); return { code: j.status_code, text: j.status || '' }; }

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
  const it = folder('게시용 임시', folder('인스타그램 백업')).getFiles(), old = [];
  while (it.hasNext()) { const f = it.next(); if (Date.now() - f.getDateCreated() > 864e5) old.push(f.getId()); }
  trash(old);
}

// ───── 업무 계정 현황 (최근 50건)

function stats() {
  if (!prop('biz.token')) return;
  const list = (api('biz', 'me/media?limit=50&fields=media_type,caption,permalink,timestamp,like_count,comments_count').data || [])
    .map(m => [new Date(m.timestamp.replace(/([+-]\d\d)(\d\d)$/, '$1:$2')), KIND[m.media_type] || m.media_type, text((m.caption || '').slice(0, 80)), m.like_count === undefined ? '' : m.like_count, m.comments_count || 0, m.permalink || '']);
  const s = sheet(STATS);
  if (s.getLastRow() > 1) s.getRange(2, 1, s.getLastRow() - 1, 6).clearContent();
  if (list.length) s.getRange(2, 1, list.length, 6).setValues(list);
}

// ───── 공용

function api(role, path, post) {
  need(role);
  return fetchJson(API + path.replace(/[{}]/g, encodeURIComponent), Object.assign({ headers: { Authorization: 'Bearer ' + prop(role + '.token') } }, post ? { method: 'post', payload: post } : {}));
}

function fetchJson(url, opt) {
  let r, j;
  try { r = UrlFetchApp.fetch(url, Object.assign({ muteHttpExceptions: true }, opt)); }
  catch (e) { throw Object.assign(new Error('인스타그램에 연결하지 못했습니다.'), { retry: true }); } // 원래 오류에는 토큰이 든 주소가 섞일 수 있어 버립니다
  try { j = JSON.parse(r.getContentText()); } catch (e) { j = {}; }
  if (r.getResponseCode() < 300 && !j.error) return j;
  const x = j.error || {}, code = Number(x.code);
  const e = new Error((x.error_user_msg || x.message || '인스타그램 오류') + ' (' + (x.code || r.getResponseCode()) + ')');
  e.auth = code === 190;
  e.retry = !e.auth && (r.getResponseCode() >= 500 || x.is_transient === true || [1, 2, 4, 17, 32, 613, 9007].includes(code));
  throw e;
}

function need(role) { if (!prop(role + '.token')) throw new Error(ROLE[role] + '을 먼저 연결해 주세요.'); }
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
    [C.text, C.files, C.key, C.work].forEach(c => { r[c] = String(r[c]); });
    if (!r[C.key] && r[C.ok] === true) { r[C.key] = 'new-' + Utilities.getUuid(); s.getRange(i + 2, C.key + 1).setValue(r[C.key]); } // 직접 적어 넣은 줄
  });
  return all;
}
function find(key) { return rows().find(r => r[C.key] === key); }
function append(list) {
  if (!list.length) return;
  const s = sheet(POSTS), at = s.getLastRow() + 1;
  if (s.getMaxRows() < at + list.length) s.insertRowsAfter(s.getMaxRows(), at + list.length - s.getMaxRows());
  s.getRange(at, 1, list.length, HEAD.length).setValues(list.map(r => r.map((v, i) => i === C.text || i === C.key ? text(v) : v)));
  s.getRange(at, C.ok + 1, list.length, 1).insertCheckboxes();
  [C.when, C.date, C.posted].forEach(c => s.getRange(at, c + 1, list.length, 1).setNumberFormat('yyyy-mm-dd hh:mm'));
}
// 도중에 시트를 정렬하거나 줄을 옮겨도 맞는 줄에 쓰도록, 쓸 때마다 번호로 줄을 다시 찾습니다
function save(key, patch) {
  const s = sheet(POSTS), n = s.getLastRow() - 1;
  if (n < 1) return;
  const i = s.getRange(2, C.key + 1, n, 1).getValues().findIndex(r => String(r[0]) === key);
  if (i < 0) return;
  Object.keys(patch).forEach(k => s.getRange(i + 2, C[k] + 1).setValue(k === 'note' || k === 'work' ? text(patch[k]) : patch[k]));
}
function folder(name, parent) {
  const box = parent || DriveApp.getRootFolder(), it = box.getFoldersByName(name);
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
