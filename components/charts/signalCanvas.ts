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
    const background = dark ? '#0e2030' : '#f7fbfd';
    const orange = dark ? '#ff9a56' : '#b6400b';
    const xs = model.xLabels.slice(0,6), ys = model.yLabels.slice(0,5);
    // Keep a selected off-screen category visible without relabelling any other cell.
    if (selected && !xs.includes(selected.xLabel)) xs[xs.length-1] = selected.xLabel;
    if (selected && !ys.includes(selected.yLabel)) ys[ys.length-1] = selected.yLabel;
    const nx = xs.length, ny = ys.length;
    const path = (points:Point[], stroke: string, weight=1, fill?:string) => {
        ctx.beginPath();
        points.forEach(({x,y},i)=>i ? ctx.lineTo(x,y) : ctx.moveTo(x,y));
        ctx.strokeStyle = stroke; ctx.lineWidth = weight;
        if(fill){ctx.fillStyle = fill;ctx.fill()}
        ctx.stroke();
    };
    const label = (s:string,x:number,y:number,size:number,color=ink,align: CanvasTextAlign='left',bold=700) => {
        ctx.font = bold+' '+size+'px "Pretendard","Malgun Gothic",sans-serif';
        ctx.textAlign=align; ctx.textBaseline='middle'; ctx.fillStyle=color; ctx.fillText(s,x,y);
    };
    ctx.setTransform(ratio,0,0,ratio,0,0);
    ctx.fillStyle=background; ctx.fillRect(0,0,width,height);
    for(let x=0;x<=width;x+=24) path([{x,y:0},{x,y:height}],line+'16');
    for(let y=0;y<=height;y+=24) path([{x:0,y},{x:width,y}],line+'16');
    label(model.title,28,35,23);
    label('0 — '+max.toLocaleString()+'건',width-28,36,20,ink,'right');
    if (!nx || !ny) { label('표시할 기록이 없습니다',480,300,22,ink,'center'); return marks; }
    const frame = (z:number) => [point(0,0,z),point(1,0,z),point(1,1,z),point(0,1,z),point(0,0,z)];
    path(frame(-.065),line,1.4,dark?'#193144':'#cddde6');
    path(frame(0),line,2,dark?'#132c40':'#eff6fa');
    for(let i=0;i<=nx*5;i++) path([point(i/nx/5,0,0),point(i/nx/5,1,0)],line+(i%5?'28':'87'));
    for(let i=0;i<=ny*5;i++) path([point(0,i/ny/5,0),point(1,i/ny/5,0)],line+(i%5?'28':'87'));
    for (const cell of model.cells) {
        const i=xs.indexOf(cell.xLabel), j=ys.indexOf(cell.yLabel);
        if(i<0 || j<0 || !cell.count) continue;
        const z=cell.count/max*rise;
        const focus=cell===selected;
        const base=(i+.5)/nx, across=(j+.5)/ny;
        const center=point(base,across,z);
        const size=Math.min(1/nx,1/ny) * (.22+.78*Math.pow(cell.count/max,.24));
        const surface=(r:number,t:number)=>point(base+Math.cos(t)*size*.50*r,across+Math.sin(t)*size*.50*r,z*(1-r*r)**3);
        const tint=(intensity:number)=>intensity>.24 ? mix([238,155,92],[235,70,13],(intensity-.24)/.76) :
            mix(dark?[119,171,198]:[113,155,178],dark?[205,233,247]:[23,76,108],intensity/.24);
        const levels=3+Math.round(13*Math.sqrt(cell.count/max));
        for(let k=levels;k>=1;k--){
            const r=k/levels, f=z*(1-r*r)**3;
            const ring=Array.from({length:65},(_,n)=>surface(r,n*Math.PI/32));
            ctx.globalAlpha=.42;
            path(ring,tint(f),1.1,background);
            ctx.globalAlpha=1;
            const dots=Math.ceil(r*(14+Math.sqrt(cell.count/max)*24));
            for(let t=0;t<dots;t++){
                const p=surface(r,(t+k*.38)*Math.PI*2/dots);
                ctx.beginPath();ctx.arc(p.x,p.y,1.23+Math.sqrt(f)*1.57,0,Math.PI*2);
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
        const edge=dir<0?260:700;
        const ty=Math.max(99,Math.min(y-35,170));
        path([{x,y:y-14},{x,y:ty},{x:edge,y:ty}],orange,1.7);
        const left=dir<0?16:700;
        ctx.fillStyle=background;ctx.fillRect(left,ty-26,244,57);
        label(clampLabel(cell.xLabel)+' · '+clampLabel(cell.yLabel),left+122,ty-10,17,ink,'center');
        label(cell.count.toLocaleString()+'건',left+122,ty+16,23,orange,'center');
    }
    label('공종  /  '+nx+'개 표시',25,height-27,17,line);
    label('전체 '+model.xLabels.length+' × '+model.yLabels.length+'  ·  공종 × 항목',480,height-27,16,line,'center');
    label((model.mode==='trade-hazard'?'위험 유형':model.mode==='trade-voice'?'응답 유형':model.mode==='trade-month'?'제출 월':'국적')+'  /  '+ny+'개 표시',width-25,height-27,17,line,'right');
    return marks;
}
