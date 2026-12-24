/* 약관본부 공용 스크립트: 전문가 공유 링크 + 등장 효과 */
(function(){
  // 1) 전문가 공유: ?n=이름&t=전화번호 가 붙은 링크로 들어오면 연락처가 그 전문가로 바뀝니다.
  var q=new URLSearchParams(location.search);
  var an=(q.get('n')||'').slice(0,20);
  var at=(q.get('t')||'').replace(/\D/g,'').slice(0,11);
  // claude.ai 공유 주소에서는 #p-01012345678 형태(전화번호)만 전달됩니다
  var hm=/^#p-(\d{9,11})$/.exec(location.hash||'');
  if(hm){at=hm[1];}
  try{ if(at) sessionStorage.setItem('bj_agent',at); else at=sessionStorage.getItem('bj_agent')||''; }catch(e){}
  if(at.length>=9){
    var pretty=at.replace(/^(\d{3})(\d{3,4})(\d{4})$/,'$1-$2-$3');
    document.querySelectorAll('[data-agent-name]').forEach(function(e){e.textContent=an?an+' 전문가':'담당 전문가'});
    document.querySelectorAll('[data-agent-tel]').forEach(function(e){e.textContent=pretty});
    document.querySelectorAll('a[data-tel]').forEach(function(a){a.href='tel:'+at});
    document.querySelectorAll('a[data-sms]').forEach(function(a){a.href='sms:'+at+'?body='+encodeURIComponent('보장분석 신청합니다')});
    document.querySelectorAll('[data-agent-badge]').forEach(function(e){e.hidden=false});
    document.querySelectorAll('[data-copy-tel]').forEach(function(b){b.setAttribute('data-copy',pretty)});
    // 내부 링크에 공유 정보 유지
    document.querySelectorAll('a[href]').forEach(function(a){
      var h=a.getAttribute('href');
      if(/^(index|services|about|contact|members|careers|care)\.html(#.*)?$/.test(h)){
        var parts=h.split('#');
        a.setAttribute('href',parts[0]+location.search+(parts[1]?'#'+parts[1]:''));
      }
    });
  }
  // 1-1) 전화번호·이메일 복사 버튼 (PC에서 전화·문자 링크가 안 열릴 때)
  document.querySelectorAll('[data-copy]').forEach(function(b){
    b.addEventListener('click',function(){
      var t=b.getAttribute('data-copy'), label=b.textContent;
      var done=function(){b.textContent='복사했습니다 ✓';b.classList.add('ok');setTimeout(function(){b.textContent=label;b.classList.remove('ok')},1600)};
      var fallback=function(){
        var ta=document.createElement('textarea');ta.value=t;ta.setAttribute('readonly','');
        ta.style.position='fixed';ta.style.top='-1000px';document.body.appendChild(ta);ta.select();
        var ok=false; try{ok=document.execCommand('copy')}catch(e){}
        document.body.removeChild(ta);
        if(ok){done()}else{window.prompt('아래 내용을 복사해 주세요',t)}
      };
      if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(t).then(done,fallback)}else{fallback()}
    });
  });
  // 2) 스크롤 등장 + 막대 애니메이션
  var io=new IntersectionObserver(function(es){es.forEach(function(e){
    if(e.isIntersecting){
      e.target.classList.add('in');
      e.target.querySelectorAll('.fill').forEach(function(f){f.style.width=f.dataset.w});
      io.unobserve(e.target);
    }
  })},{threshold:.22});
  document.querySelectorAll('[data-reveal],.panel').forEach(function(e){io.observe(e)});
  // 3) 모바일 메뉴
  var mb=document.querySelector('.menu-btn'), nl=document.querySelector('.navlinks');
  if(mb&&nl){mb.addEventListener('click',function(){nl.classList.toggle('open');mb.textContent=nl.classList.contains('open')?'✕':'☰'});}
})();
