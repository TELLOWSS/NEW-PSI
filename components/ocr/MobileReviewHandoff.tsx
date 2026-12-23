import React,{useMemo,useState} from 'react';
import type {WorkerRecord} from '../../types';
import {isAdminAuthenticated,refreshAdminAuthentication} from '../../utils/adminGuard';
import {openPaperHandoff,protectPaperHandoff} from '../../utils/encryptedLocalBackupArchive';
import {captureBundle,captureFile,decodeHandoff,isCapture,referenceBundle} from '../../utils/mobileReviewHandoff';
import {parseSignatureBankFiles,type SignatureBankIndex} from '../../utils/signatureReferenceBank';
import {downloadText} from '../../utils/psiPaperReview';
import './MobileReviewHandoff.css';

type Props={
    records:WorkerRecord[];
    batch:WorkerRecord[];
    bank?:SignatureBankIndex;
    onBank:(bank?:SignatureBankIndex)=>void;
    onReview:(file:File)=>Promise<void>;
};
type Task='review'|'export'|'reference'|'receive';
const tasks:Record<Task,string>={review:'이 기기에서 대조',export:'촬영분 PC로 보내기',reference:'서명 자료 준비',receive:'인계 파일 열기'};

export function MobileReviewHandoff({records,batch,bank,onBank,onReview}:Props) {
    const [task,setTask]=useState<Task>(batch.length?'review':'receive');
    const [source,setSource]=useState(batch.length?'batch':'all');
    const [query,setQuery]=useState('');
    const [chosen,setChosen]=useState<number[]>([]);
    const [file,setFile]=useState<File>();
    const [busy,setBusy]=useState(false);
    const [info,setInfo]=useState('');
    const [error,setError]=useState('');
    const [limit,setLimit]=useState(12);
    const [folder,setFolder]=useState<SignatureBankIndex>();
    const [confirmed,setConfirmed]=useState(false);
    const list=useMemo(()=>(source==='batch'?batch:records).filter(isCapture),[source,batch,records]);
    const live=React.useRef(true);
    React.useEffect(()=>{live.current=true;return ()=>{live.current=false;};},[]);
    React.useEffect(()=>{setChosen([]);setConfirmed(false);},[list,folder]);
    const active=()=>live.current&&isAdminAuthenticated();
    const entries=folder?.entries||[];
    const exporting=task==='reference'||task==='export';
    const options=task==='reference'?entries.map(r=>[r.standardTrade,r.workerName].join(' · ')):
        list.map(r=>[r.date,r.siteId||r.psiBigDataMeta?.siteId||'현장 미지정',r.jobField,r.name||'성명 미확인'].join(' · '));
    const matches=options.map((label,index)=>({label,index})).filter(r=>r.label.includes(query.trim()));
    function clear(){
        setChosen([]);setInfo('');setError('');setQuery('');setLimit(12);setFile(undefined);setConfirmed(false);
    }
    async function run(e:React.FormEvent<HTMLFormElement>){
        e.preventDefault();
        if(busy)return;
        const form=e.currentTarget;
        const data=new FormData(form);
        const secret=String(data.get('secret')||'');
        setInfo('');setError('');setBusy(true);
        try{
            if(exporting && (secret!==data.get('repeat') || !confirmed))throw Error('인계 암호와 확인 항목을 다시 확인하세요.');
            if(!await refreshAdminAuthentication())throw Error('관리자 로그인을 확인하세요.');
            if(!active())return;
            if(task==='receive'){
                if(!file)throw Error('인계 파일을 선택하세요.');
                const result=decodeHandoff(await openPaperHandoff(file,secret));
                if(!active())return;
                if(result.kind==='captures') await onReview(result.file);
                else {
                    onBank(result.bank);
                    setInfo('서명 기준 '+result.count+'명을 연결했습니다. 이 기기에서 대조를 선택하세요.');
                }
            }else if(task==='review'){
                await onReview(captureFile(chosen.map(i=>list[i])));
            }else{
                const bundle=task==='reference'?await referenceBundle(chosen.map(i=>entries[i])):captureBundle(chosen.map(i=>list[i]));
                const payload=await protectPaperHandoff(JSON.stringify(bundle),secret);
                if(!active())return;
                downloadText(payload,'PSI-'+bundle.kind+'-'+Date.now()+'.psi','application/octet-stream');
                setInfo(bundle.count+'건의 암호화 파일 저장을 요청했습니다. 다운로드를 확인하고 파일을 상대 기기로 옮기세요. 인계 암호는 별도로 전달하세요. 원본은 유지됩니다.');
                setConfirmed(false);
            }
        }catch(ex){setError(ex instanceof Error?ex.message:'자료를 열 수 없습니다.');}
        finally{
            form.querySelectorAll<HTMLInputElement>('input[type=password]').forEach(field=>{field.value=''});
            setBusy(false);
        }
    }
    return <section className="psi-transfer" aria-label="휴대폰과 PC 대조">
        <h3>휴대폰과 PC에서 이어서 대조</h3>
        <p>촬영 직후 통계는 잠정치입니다. 서명 폴더가 있는 PC에서 확인하거나, 필요한 표본만 휴대폰에 가져올 수 있습니다.</p>
        <div className="pt-actions">{(Object.keys(tasks) as Task[]).map(k=>
            <button key={k} type="button" disabled={busy} aria-pressed={task===k} onClick={()=>{clear();setFolder(undefined);setTask(k)}}>{tasks[k]}</button>)}</div>
        {bank&&<div className="pt-actions"><b>서명 기준 {bank.totalWorkers}명 연결됨</b>
            <button type="button" disabled={busy} onClick={()=>{onBank(undefined);setInfo('서명 기준을 해제했습니다.')}}>연결 해제</button></div>}
        <form key={task} onSubmit={run}><fieldset disabled={busy}>
            {task==='receive'?<>
                <p>다른 기기에서 옮긴 .psi 파일을 여세요. 촬영분은 원본 대조 화면에 열리며 서명 기준은 이 탭에만 연결됩니다.</p>
                <input aria-label="인계 파일" type="file" required accept=".psi" onChange={e=>setFile(e.target.files?.[0])}/>
            </>:<>
                {task==='reference'?<>
                    <p>PC의 이름·서명 폴더를 선택한 뒤 인계할 사람만 고르세요. 폴더 경로는 제외합니다.</p>
                    <input aria-label="인계용 서명 폴더" type="file" multiple {...({webkitdirectory:''} as React.InputHTMLAttributes<HTMLInputElement>)}
                        onChange={e=>{clear();setFolder(parseSignatureBankFiles(Array.from(e.target.files||[])))}}/>
                </>:<>
                    <p>{task==='review'?'선택한 사진을 원본 대조 화면에서 엽니다. 서명은 참고자료이며 담당자가 일치 여부를 판정합니다.':'촬영 원본, 성명, 국적, 공종과 판독 답변이 포함됩니다. PC에서 인계 파일을 연 뒤 서명 기준 폴더를 선택하세요.'}</p>
                    <select aria-label="촬영분 범위" value={source} onChange={e=>{clear();setSource(e.target.value)}}>
                        {!!batch.length&&<option value="batch">이번 분석분</option>}<option value="all">기기에 저장된 원본 사진</option>
                    </select>
                </>}
                {!!options.length?<><input aria-label="대조 대상 검색" value={query} onChange={e=>{setQuery(e.target.value);setLimit(12)}} placeholder="성명, 공종 또는 날짜로 검색"/>
                    <b>선택 {chosen.length}건 · 1회 30건, 24MB 이내</b>
                    <div className="pt-options">{matches.slice(0,limit).map(({index:i,label})=><label key={i}>
                        <input type="checkbox" checked={chosen.includes(i)} disabled={chosen.length>=30&&!chosen.includes(i)}
                            onChange={e=>{setConfirmed(false);setChosen(e.target.checked?[...chosen,i]:chosen.filter(n=>n!==i))}}/>{label}</label>)}
                        {matches.length>limit&&<button type="button" onClick={()=>setLimit(n=>n+12)}>더 보기</button>}
                        {!matches.length&&<p>검색 결과가 없습니다.</p>}
                    </div></>:<p>{task==='reference'?'성명_1.png와 성명_2.png 형식의 폴더를 선택하세요.':'대조할 원본 사진이 없습니다.'}</p>}
            </>}
            {task!=='review'&&<>
                <input name="secret" aria-label="인계 암호" type="password" required minLength={12} maxLength={1024} placeholder="인계 전용 암호 12자 이상" autoComplete="new-password"/>
                {exporting&&<>
                    <input name="repeat" aria-label="인계 암호 재입력" type="password" required minLength={12} maxLength={1024} placeholder="암호 다시 입력" autoComplete="new-password"/>
                    <label><input type="checkbox" required checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>선택한 개인정보를 인계할 권한과 수신 기기를 확인했습니다.</label>
                </>}
                <p>암호를 잊으면 열 수 없습니다. 업무용 기기에서만 열고 대조 후 파일을 삭제하세요.</p>
            </>}
            <button type="submit" disabled={busy || (task==='receive'?!file:!chosen.length)}>{busy?'처리 중…':exporting?'암호화 파일 저장':task==='receive'?'암호로 열기':'선택한 원본 대조'}</button>
        </fieldset></form>
        {info&&<p role="status">{info}</p>}{error&&<p role="alert">{error}</p>}
    </section>;
}
