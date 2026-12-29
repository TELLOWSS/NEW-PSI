import type { RiskTopographyModel, TopographyCell } from '../../utils/riskTopographyMath';

export interface Mark { x: number; y: number; cell: TopographyCell }
export const width = 960, height = 604;
const point = (u: number,v: number,z: number) => ({x: 480+(u-v)*340, y: 325+(u+v-1)*175-z*91});
type Point = ReturnType<typeof point>;
const clampLabel = (s:string) => s.length > 8 ? s.slice(0,7)+'…' : s;
const mix = (a:number[], b:number[], t:number) => 'rgb('+a.map((c,i)=>Math.round(c+(b[i]-c)*t)).join(',')+')';

// Gaussian profiles are confined to one cell. Height at its centre is the exact count / scale.
export function renderRiskTopographyCanvas(canvas: HTMLCanvasElement, model: RiskTopographyModel, dark: boolean,
    selected = model.peaks[0], max = model.peaks[0]?.count || 1, rise = 1): Mark[] {
    const marks: Mark[] = [];
    const ratio = 2;
    if (canvas.width !== width*ratio) canvas.width = width*ratio;
    if (canvas.height !== height*ratio) canvas.height = height*ratio;
    const ctx = canvas.getContext('2d');
    if (!ctx) return marks;
    const ink = dark ? '#e1f3ff' : '#172f45', line = dark ? '#7da0bb' : '#56778c';
    const muted = dark ? '#99b8cf' : '#5a7386';
    const background = dark ? '#0e2030' : '#f7fbfd';
    const orange = dark ? '#ff9a56' : '#b6400b';
    const xs = model.xLabels.slice(0,6), ys = model.yLabels.slice(0,5);
    // Keep a selected off-screen category visible without relabelling any other cell.
    if (selected && !xs.includes(selected.xLabel)) xs[xs.length-1] = selected.xLabel;
    if (selected && !ys.includes(selected.yLabel)) ys[ys.length-1] = selected.yLabel;
    const nx = xs.length, ny = ys.length;
    const path = (points:Point[], stroke: string, weight=1, fill?:string, dash?: number[]) => {
        ctx.beginPath();
        ctx.setLineDash(dash || []);
        points.forEach(({x,y},i)=>i ? ctx.lineTo(x,y) : ctx.moveTo(x,y));
        ctx.strokeStyle = stroke; ctx.lineWidth = weight;
        if(fill){ctx.fillStyle = fill;ctx.fill()}
        ctx.stroke();
        ctx.setLineDash([]);
    };
    const label = (s:string,x:number,y:number,size:number,color=ink,align: CanvasTextAlign='left',bold=700) => {
        ctx.font = bold+' '+size+'px "Pretendard","Malgun Gothic",sans-serif';
        ctx.textAlign=align; ctx.textBaseline='middle'; ctx.fillStyle=color; ctx.fillText(s,x,y);
    };
    const drawCrosshair = (cx: number, cy: number, size = 7) => {
        path([{x:cx-size,y:cy},{x:cx+size,y:cy}],line+'99',1.1);
        path([{x:cx,y:cy-size},{x:cx,y:cy+size}],line+'99',1.1);
    };
    ctx.setTransform(ratio,0,0,ratio,0,0);
    ctx.fillStyle=background; ctx.fillRect(0,0,width,height);
    for(let x=0;x<=width;x+=24) path([{x,y:0},{x,y:height}],line+'14');
    for(let y=0;y<=height;y+=24) path([{x:0,y},{x:width,y}],line+'14');
    // Architectural outer blueprint frame & corner registration crosshairs
    path([{x:14,y:14},{x:width-14,y:14},{x:width-14,y:height-14},{x:14,y:height-14},{x:14,y:14}],line+'40',1);
    drawCrosshair(14,14); drawCrosshair(width-14,14);
    drawCrosshair(14,height-14); drawCrosshair(width-14,height-14);
    label(model.title,28,33,22);
    label('실제 제출 '+model.totalSubmitted.toLocaleString('ko-KR')+'건 · 공종 × 항목 집중 지형도',28,55,12,muted,'left',600);
    // Compact top-right density color ramp legend (real scale only)
    const legendRight = width - 28;
    const rampW = 92, rampH = 8, rampX = legendRight - rampW - 32, rampY = 49;
    label('0 — '+max.toLocaleString('ko-KR')+'건',legendRight,33,19,ink,'right');
    const grad = ctx.createLinearGradient(rampX,0,rampX+rampW,0);
    grad.addColorStop(0,dark?'rgb(119,171,198)':'rgb(113,155,178)');
    grad.addColorStop(0.32,dark?'rgb(138,208,224)':'rgb(48,132,162)');
    grad.addColorStop(0.65,'rgb(238,155,92)');
    grad.addColorStop(1,'rgb(235,70,13)');
    ctx.fillStyle=grad; ctx.fillRect(rampX,rampY,rampW,rampH);
    ctx.strokeStyle=line+'66'; ctx.lineWidth=0.8; ctx.strokeRect(rampX,rampY,rampW,rampH);
    label('낮음',rampX-6,rampY+4,11,muted,'right',600);
    label('집중',rampX+rampW+6,rampY+4,11,orange,'left',700);
    if (!nx || !ny) { label('표시할 기록이 없습니다',480,300,22,ink,'center'); return marks; }
    const frame = (z:number) => [point(0,0,z),point(1,0,z),point(1,1,z),point(0,1,z),point(0,0,z)];
    path(frame(-.065),line,1.4,dark?'#193144':'#cddde6');
    path(frame(0),line,2,dark?'#132c40':'#eff6fa');
    // Architectural outer ruler tick marks along back diamond edges
    for(let i=0;i<=nx*4;i++){
        const u=i/(nx*4);
        const major=i%4===0;
        const p0=point(u,0,0), p1=point(u,major?-0.04:-0.02,0);
        path([p0,p1],line+(major?'88':'44'),major?1.1:0.7);
    }
    for(let i=0;i<=ny*4;i++){
        const v=i/(ny*4);
        const major=i%4===0;
        const p0=point(0,v,0), p1=point(major?-0.04:-0.02,v,0);
        path([p0,p1],line+(major?'88':'44'),major?1.1:0.7);
    }
    for(let i=0;i<=nx*5;i++) path([point(i/nx/5,0,0),point(i/nx/5,1,0)],line+(i%5?'22':'78'),i%5?0.8:1.1);
    for(let i=0;i<=ny*5;i++) path([point(0,i/ny/5,0),point(1,i/ny/5,0)],line+(i%5?'22':'78'),i%5?0.8:1.1);
    for (const cell of model.cells) {
        const i=xs.indexOf(cell.xLabel), j=ys.indexOf(cell.yLabel);
        if(i<0 || j<0 || !cell.count) continue;
        const z=cell.count/max*rise;
        const focus=cell===selected;
        const base=(i+.5)/nx, across=(j+.5)/ny;
        const center=point(base,across,z);
        const size=Math.min(1/nx,1/ny) * (.26+.74*Math.pow(cell.count/max,.26));
        const surface=(r:number,t:number)=>point(base+Math.cos(t)*size*.50*r,across+Math.sin(t)*size*.50*r,z*(1-r*r)**2.6);
        const tint=(intensity:number)=>{
            if(intensity>.55) return mix([238,130,68],[235,66,14],(intensity-.55)/.45);
            if(intensity>.24) return mix(dark?[138,208,224]:[56,138,168],[238,155,92],(intensity-.24)/.31);
            return mix(dark?[114,166,194]:[120,162,184],dark?[138,208,224]:[56,138,168],intensity/.24);
        };
        const levels=4+Math.round(14*Math.sqrt(cell.count/max));
        for(let k=levels;k>=1;k--){
            const r=k/levels, f=z*(1-r*r)**2.6;
            const ring=Array.from({length:65},(_,n)=>surface(r,n*Math.PI/32));
            ctx.globalAlpha=0.38;
            path(ring,tint(f),k%3===0?1.25:0.85,background);
            ctx.globalAlpha=1;
            const dots=Math.ceil(r*(18+Math.sqrt(cell.count/max)*30));
            for(let t=0;t<dots;t++){
                const p=surface(r,(t+k*.41)*Math.PI*2/dots);
                ctx.beginPath();ctx.arc(p.x,p.y,1.05+Math.sqrt(f)*1.55,0,Math.PI*2);
                ctx.fillStyle=tint(f); ctx.fill();
            }
        }
        marks.push({...center,cell});
        if(focus){
            const corners=[[i,j],[i+1,j],[i+1,j+1],[i,j+1],[i,j]];
            path(corners.map(([u,v])=>point(u/nx,v/ny,0)),orange,2.4);
        }
    }
    xs.forEach((s,i)=>{
        const p=point((i+.5)/nx,1,-.07);
        path([p,{x:p.x-13,y:p.y+11}],line);
        label(clampLabel(s),p.x-18,p.y+16,18,s===selected?.xLabel?orange:ink,'right');
    });
    ys.forEach((s,i)=>{
        const p=point(1,(i+.5)/ny,-.07);
        path([p,{x:p.x+13,y:p.y+11}],line);
        label(clampLabel(s),p.x+18,p.y+16,18,s===selected?.yLabel?orange:ink);
    });
    // Numbered map pins stay synchronized with the ranked HTML list.
    for(const m of marks.filter(m=>model.peaks.indexOf(m.cell)<4 || m.cell===selected).sort((a,b)=>Number(a.cell===selected)-Number(b.cell===selected))){
        const active=m.cell===selected, rank=model.peaks.indexOf(m.cell)+1;
        ctx.beginPath(); ctx.arc(m.x,m.y,14,0,Math.PI*2);
        ctx.fillStyle=active?'#bd450e':'#1c4963';ctx.fill();
        ctx.strokeStyle='#fff';ctx.lineWidth=2;ctx.stroke();
        label(String(rank),m.x,m.y+1,rank<100?16:12,'white','center');
    }
    const target=marks.find(m=>m.cell===selected);
    if(target){
        const {x,y,cell}=target;
        const dir=x<480?-1:1;
        const edge=dir<0?264:696;
        const ty=Math.max(114,Math.min(y-38,184));
        path([{x,y:y-14},{x,y:ty},{x:edge,y:ty}],orange,1.5,undefined,[5,3]);
        const left=dir<0?20:696;
        ctx.fillStyle=background;ctx.fillRect(left,ty-34,244,72);
        ctx.strokeStyle=orange;ctx.lineWidth=1.4;ctx.strokeRect(left,ty-34,244,72);
        ctx.fillStyle=orange;ctx.fillRect(left,ty-34,4,72);
        label('[ 집중 구간 ]',left+124,ty-20,11,orange,'center',800);
        label(clampLabel(cell.xLabel)+' · '+clampLabel(cell.yLabel),left+124,ty-1,16,ink,'center',700);
        label(cell.count.toLocaleString('ko-KR')+'건',left+124,ty+23,22,orange,'center',800);
    }
    label('공종  /  '+nx+'개 표시',28,height-27,16,line);
    label('전체 '+model.xLabels.length+' × '+model.yLabels.length+'  ·  공종 × 항목',480,height-27,15,line,'center');
    label((model.mode==='trade-hazard'?'위험 유형':model.mode==='trade-voice'?'응답 유형':model.mode==='trade-month'?'제출 월':'국적')+'  /  '+ny+'개 표시',width-28,height-27,16,line,'right');
    return marks;
}
