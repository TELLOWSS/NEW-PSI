'use strict';
const stages=[
 {role:'근로자',meta:'작업 전 자기기입',title:'내 작업에서 본 위험을 적습니다',body:'근로자가 자기 작업의 위험을 자신의 말로 남깁니다. 기록은 관리자가 확인할 출발점이지, 개인 점수를 매기는 답안지가 아닙니다.',label:'예시 원문',detail:'“통로에 놓인 자재에 발이 걸릴 뻔했어요.”',extra:'통로 이용 중 · 자재 적치 · 발 걸림 위험',action:'이 기록을 관리자에게 넘겨보기',history:'근로자 원문 기록',nextStatus:'기록됨 · 관리자 확인 대기'},
 {role:'현장 관리자',meta:'원문과 현장 대조',title:'위험을 확인하고 조치할 일을 정합니다',body:'관리자가 기록의 위치와 작업 조건을 현장에서 확인합니다. 같은 표현이라도 통행량과 작업 상황을 확인한 뒤 조치가 필요한지를 판단합니다.',label:'확인 결과 예시',detail:'통로 일부에 자재가 놓여 있음을 확인함.',extra:'예시 관리 기록: 조치 담당과 완료 시 확인 방법을 남김.',action:'확인하고 조치 단계로',history:'원문과 현장 대조',nextStatus:'현장 확인 · 조치 필요'},
 {role:'현장 관리자',meta:'조치와 근거',title:'조치한 내용과 근거를 남깁니다',body:'무엇을 바꿨는지와 누가 확인했는지를 남깁니다. 한 번 정리한 사실만으로 같은 위험이 다시 생기지 않는다고 결론 내리지 않습니다.',label:'조치 기록 예시',detail:'통로에 있던 자재를 정리하고 정리 후 사진을 남긴 것으로 가정합니다.',extra:'담당: 현장 관리 담당 · 재확인: 다음 통로 점검',action:'조치 기록을 교육으로 연결',history:'조치 내용과 결과 근거 기록',nextStatus:'조치 기록됨 · 재확인 필요'},
 {role:'작업반과 관리자',meta:'다음 전파교육',title:'바뀐 내용이 다시 근로자에게 돌아갑니다',body:'실제로 나온 위험과 조치 내용을 다음 월간 교육에 공유합니다. 교육은 즉시 필요한 조치를 미루는 절차가 아닙니다.',label:'다음 교육에서 다룰 질문',detail:'“내가 이용할 통로에 같은 문제가 다시 생겼는지, 어디에서 확인할까요?”',extra:'교육 서명 여부와 위험을 이해했는지는 따로 봅니다.',action:'다음 점검으로 넘겨보기',history:'다음 전파교육에 반영',nextStatus:'교육 반영 · 재확인 대기'},
 {role:'본사와 현장',meta:'다음 점검',title:'같은 위험이 남았는지 다시 봅니다',body:'다음 점검의 가상 결과를 선택해 보세요. 조치했다는 기록은 그대로 두되, 실제 재확인 결과에 따라 다음 행동이 달라집니다.',label:'재확인 결과 선택',detail:'같은 구간을 점검한 가상의 두 가지 결과입니다.',extra:'두 선택을 번갈아 눌러 바뀌는 상태를 비교할 수 있습니다.'}
];
const state={index:0,notes:Array(4).fill(false),outcome:null};
const outcomes={
  cleared:{status:'제거 확인 · 근거 보관',tone:'closed',label:'이 구간의 위험 제거 확인',detail:'재확인 시 같은 구간에 자재가 없음을 현장에서 확인한 것으로 가정합니다.',extra:'이 기록은 확인한 장소와 시점의 결과입니다. 다른 구간까지 안전하다는 뜻은 아닙니다.',event:'재확인: 해당 위험 제거 확인'},
  repeated:{status:'반복 확인 · 추가 조치 필요',tone:'open',label:'같은 위험이 다시 확인됨',detail:'같은 통로에 자재가 다시 놓였습니다. 조치 이력은 남기고 위험을 다시 열어 담당과 기한을 새로 정합니다.',extra:'조치 한 번을 성과로 보지 않고, 같은 위험이 왜 재발했는지 다음 점검까지 추적합니다.',event:'재확인: 반복 위험, 추가 조치 필요'}
};
const el=s=>document.querySelector(s), buttons=[...document.querySelectorAll('[data-stage]')];
function content(node,tag,value,cls){
 const child=document.createElement(tag);
 if(cls) child.className=cls;
 child.textContent=value;node.append(child);return child;
}
function action(label,style,fn,pressed){
 const b=content(el('#stageControls'),'button',label,'button '+style);
 b.type='button';
 if(pressed!==undefined)b.setAttribute('aria-pressed',String(pressed));
 b.addEventListener('click',fn);return b;
}
function updateLedger(){
 const hist=el('#history'), flag=el('#ledgerStatus');hist.replaceChildren();
 let status='체험 시작 · 기록 전',tone='neutral';
 for(let i=0;i<4;i++)if(state.notes[i]){
  content(hist,'li',stages[i].history);status=stages[i].nextStatus;tone=i===1||i===2?'open':'neutral';
 }
 if(state.outcome){const o=outcomes[state.outcome];content(hist,'li',o.event);status=o.status;tone=o.tone;}
 if(!hist.children.length)content(hist,'li','체험 버튼을 누르면 여기에 기록이 쌓입니다.');
 flag.dataset.tone=tone;
 if(flag.textContent!==status)flag.textContent=status;
}
function render(focusTitle=false,focusOutcome=null){
 const i=state.index, data=stages[i], selected=i===4&&state.outcome?outcomes[state.outcome]:null;
 el('#role').textContent=data.role;el('#stageMeta').textContent=data.meta;
 el('#stageTitle').textContent=data.title;el('#stageBody').textContent=data.body;
 const detail=el('#stageDetail');detail.replaceChildren();
 content(detail,'strong',selected?.label||data.label,'label');
 content(detail,'div',selected?.detail||data.detail);
 content(detail,'div',selected?.extra||data.extra,'what');
 el('#stageControls').replaceChildren();
 let actions={};
 if(i<4){
  action(data.action,'primary',()=>{
   for(let j=0;j<=i;j++)state.notes[j]=true;
   state.index=i+1;render(true);
  });
  el('#stageNote').textContent='이 버튼은 가상 기록만 넘깁니다. 실제 업무에 제출되지 않습니다.';
 }else{
  for(const [k,l] of [['cleared','제거 확인 예시'],['repeated','같은 위험 반복 예시']]){
   actions[k]=action(l,state.outcome===k||(!state.outcome&&k==='cleared')?'primary':'secondary',()=>{
    state.notes.fill(true);state.outcome=k;render(false,k);
   },state.outcome===k);
  }
  el('#stageNote').textContent='가상의 두 결과 중 하나를 골라 상태가 바뀌는 것을 확인할 수 있습니다.';
 }
 for(const b of buttons){if(Number(b.dataset.stage)===i)b.setAttribute('aria-current','step');else b.removeAttribute('aria-current');}
 updateLedger();
 if(focusTitle){
  const title=el('#stageTitle'), panel=el('#panel');
  title.focus({preventScroll:true});
  const rect=panel.getBoundingClientRect();
  if(rect.top<12 || rect.top>innerHeight*.65)panel.scrollIntoView({block:'start',behavior:'instant'});
 }
 if(focusOutcome&&actions[focusOutcome])actions[focusOutcome].focus({preventScroll:true});
}
for (const b of buttons)b.addEventListener('click',()=>{state.index=Number(b.dataset.stage);render(true);});
el('#reset').addEventListener('click',()=>{state.index=0;state.notes.fill(false);state.outcome=null;render(true);});
render();
