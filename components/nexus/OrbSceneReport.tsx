import React from 'react';
import type { buildOrbOperations, OrbCaseFilter } from '../../utils/aetherOperations';
import type { SiteWeatherSnapshot } from '../../utils/siteWeatherService';
import { IconChevronRight, OrbGlyph } from './AetherIcons';
import './OrbSceneReport.css';

export type PhotoView = 'pending' | 'revise' | 'verified' | 'all';
type Scene = 1 | 2 | 3 | 4;
type Row = { label: string; value: number | string; unit: string; color: string; open: () => void };

interface Props {
  scene: Scene;
  zoom: number;
  operations: ReturnType<typeof buildOrbOperations>;
  weather?: SiteWeatherSnapshot;
  weatherSite?: string;
  loading: boolean;
  onPhoto: (view: PhotoView) => void;
  onCases: (view: OrbCaseFilter) => void;
  onWeather: () => void;
}

const cyan = '#62deff', gold = '#ffbd69', rose = '#ff718d', mint = '#50edbe', violet = '#b6a2ff';
const polar = (angle: number, r: number) => [260 + Math.sin(angle) * r, 134 - Math.cos(angle) * r];

function SceneArt({ scene, rows, progress, weather }: {
  scene: Scene; rows: Row[]; progress: number; weather?: SiteWeatherSnapshot;
}) {
  const values = rows.map(row => Number(row.value) || 0);
  const total = values.reduce((a, b) => a + b, 0);
  const amplitude = weather ? Math.min(1, weather.windGustMs / 20) : 0;
  return (
    <svg viewBox={scene === 2 || scene === 4 ? '80 0 360 268' : '0 0 520 268'} aria-hidden="true" className="scene-art">
      <defs>
        <radialGradient id="psi-focus">
          <stop stopColor="currentColor" stopOpacity=".23" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="psi-breeze">
          <stop stopColor="#6599ff" stopOpacity="0" />
          <stop offset=".25" stopColor="#6599ff" />
          <stop offset=".53" stopColor="#c2fff6" />
          <stop offset=".8" stopColor="#37ddf5" />
          <stop offset="1" stopColor="#37ddf5" stopOpacity="0" />
        </linearGradient>
        {rows.map(({color}, i) => (
          <linearGradient key={i} id={'psi-light-' + i} x1="0" x2="0" y1="0" y2="1">
            <stop stopColor={color} stopOpacity=".96" />
            <stop offset=".55" stopColor={color} stopOpacity=".35" />
            <stop offset="1" stopColor={color} stopOpacity=".08" />
          </linearGradient>
        ))}
        <linearGradient id="psi-glass">
          <stop stopColor="white" stopOpacity=".05" />
          <stop offset=".15" stopColor="white" stopOpacity=".44" />
          <stop offset=".37" stopColor="white" stopOpacity=".03"/>
          <stop offset=".75" stopColor="#020a21" stopOpacity=".47"/>
          <stop offset=".96" stopColor="white" stopOpacity=".2"/>
          <stop offset="1" stopColor="white" stopOpacity=".02"/>
        </linearGradient>
        <radialGradient id="psi-atmosphere" cx=".36" cy=".33" r=".69">
          <stop stopColor="#183853"/><stop offset=".62" stopColor="#081728" />
          <stop offset=".88" stopColor="#0e334e"/><stop offset="1" stopColor="#48c6e6"/>
        </radialGradient>
      </defs>
      <ellipse cx="260" cy="134" rx="235" ry="134" fill="url(#psi-focus)" />
      {scene === 1 && <>
        {[0, 1, 2, 3].map(i => <path key={i} d={`M40 ${205-i*48}h440`} stroke="#9bdcff" opacity=".19" strokeDasharray="2 6" />)}
        {rows.map(({color}, i) => {
          const h = values[i] / Math.max(1, ...values) * 150;
          return <g key={i} transform={`translate(${120+i*140} 208)`} fill={color}>
            <ellipse rx="66" ry="17" fill="none" stroke={color} opacity=".25" />
            <ellipse rx="54" ry="13" opacity=".16" />
            {h > 0 && <>
              <g className="scene-column">
              <path d={`M-42 0v-${h}h84v${h}Q0 23 -42 0`} fill={`url(#psi-light-${i})`} stroke={color} strokeOpacity=".65" />
              {Array.from({length: Math.floor(h/6)}, (_, j) =>
                <path key={j} d={`M-42 ${-j*6}q42 21 84 0`} stroke={color} opacity=".48" fill="none" />)}
              <path d={`M-42 0v-${h}h84v${h}Q0 23 -42 0`} fill="url(#psi-glass)" />
              {[-30,-12,7,28].map((x, lane) =>
                <path key={x} d={`M${x} 0v-${h}`} pathLength="100" stroke="#e8ffff"
                  className="scene-lift" strokeWidth={lane%2 ? 1.1 : 2}
                  style={{animationDelay: -lane*.43 + 's'}} />)}
              <ellipse cy={-h} rx="42" ry="10" fill={color} stroke="#edffff" className="scene-glow" style={{color}} />
              </g>
            </>}
            {!h && <ellipse rx="42" ry="10" fill="#102133" stroke={color} strokeWidth="1.4" />}
            <text y={-h-21} fontSize="23" fontWeight="700" textAnchor="middle">{values[i]}</text>
            <text y="46" fontSize="17" fontWeight="600" textAnchor="middle">{rows[i].label}</text>
          </g>;
        })}
      </>}
      {scene === 2 && <>
        <circle cx="260" cy="134" r="93" fill="none" stroke="#20384f" strokeWidth="28" />
        {rows.map(({color}, i) => {
          const start = values.slice(0,i).reduce((a,b) => a+b,0) / (total || 1);
          const length = values[i] / (total || 1);
          if (!length) return null;
          const gap = length === 1 ? 0 : Math.min(.009, length / 4);
          return <g key={i} transform={`rotate(${-90 + (start + gap/2)*360} 260 134)`}>
            {[93, 76].map(r => <circle key={r} cx="260" cy="134" r={r} pathLength="1" fill="none"
              stroke={color} strokeWidth={r === 93 ? 26 : 2} strokeDasharray={`${length-gap} 1`} className="scene-glow" style={{color}} />)}
            <circle cx="260" cy="134" r="102" pathLength="1" fill="none" stroke="white"
              strokeWidth="1.5" opacity=".72" strokeDasharray={`${length-gap} 1`} />
            <g className="scene-population">
              {Array.from({length: Math.max(1,Math.round(190*length))}, (_,n) => {
                const theta = (length-gap)*Math.PI*2*((n*.618034+.5)%1);
                const radius = 93 + Math.sin(17*n)*9;
                return <circle key={n} cx={260+Math.cos(theta)*radius} cy={134+Math.sin(theta)*radius}
                  r={n%4 ? .95 : 1.75} fill={n%3 ? '#071826' : 'white'} opacity=".8" />;
              })}
            </g>
          </g>;
        })}
        {Array.from({length:100}, (_,i) => <path key={i} d={`M260 17v${i%5 ? -4 : -10}`}
          transform={`rotate(${i*3.6} 260 134)`} stroke="#c6e4ff" opacity={i%5 ? .28 : .72} />)}
      </>}
      {scene === 3 && <>
        {[70, 94, 118].map(r => <circle key={r} cx="260" cy="134" r={r} fill="none" stroke="#6bb7ff"
          strokeOpacity=".24" strokeDasharray={r === 94 ? '2 5' : undefined} />)}
        {Array.from({length:32}, (_,i) => {
          const y = 55+i*5;
          const d = `M0 ${y} C140 ${y+115}, 164 ${y-134-amplitude*65}, 280 ${y-28+i*2} S420 ${y+75-i*3}, 520 ${y-20}`;
          return <path key={i} d={d} stroke="url(#psi-breeze)" fill="none"
            strokeWidth={i%7 ? 1.2 : 2.4} opacity={weather ? .38+i%7*.08 : .25}
            className={!amplitude || i%7 ? undefined : 'scene-wind'}
            style={{animationDuration:(13-10*amplitude)+'s',animationDelay:-i*.25+'s'}} />;
        })}
        <circle cx="260" cy="134" r="88" fill={weather ? 'url(#psi-atmosphere)' : '#07192c'}
          fillOpacity=".94" stroke="#88daff" strokeOpacity=".52" />
        {weather && <>
          <circle className={amplitude ? 'scene-compass' : undefined} style={{animationDuration:(24-18*amplitude)+'s'}}
            cx="260" cy="134" r="100" stroke="#92efff" strokeWidth="2" strokeDasharray="39 16 2 9 4 29" fill="none" />
          {weather.precipitationMm > 0 && Array.from({length: Math.min(38,Math.ceil(weather.precipitationMm*7))},(_,i) =>
            <path key={i} d={`M${i%2 ? 38+i*3 : 482-i*3} 30l-27 190`} pathLength="100"
              stroke="#99eeff" className="scene-rain" style={{animationDelay:-i*.18+'s'}} />)}
        </>}
      </>}
      {scene === 4 && <>
        <circle cx="260" cy="134" r="79" fill="url(#psi-focus)" stroke="#3b8c95" strokeOpacity=".4" />
        {progress>0 && <g className="scene-repair">
          {[67,73,79].map((r,i)=><circle key={r} cx="260" cy="134" r={r}
            fill="none" stroke={mint} opacity={.22+i*.16} transform="rotate(135 260 134)"
            pathLength="1" strokeDasharray={`${progress*.75} 1`} />)}
        </g>}
        {Array.from({length:81}, (_,i) => {
          const angle = (i/80-.5)*Math.PI*1.5;
          const start = polar(angle, 105), end = polar(angle, i%5 ? 117 : 124);
          return <line key={i} x1={start[0]} y1={start[1]} x2={end[0]} y2={end[1]}
            stroke={progress > 0 && i/80 <= progress ? mint : '#2b485d'} strokeWidth="3" />;
        })}
        {[1,progress].map((ratio,i) => <circle key={i} cx="260" cy="134" r="91" pathLength="1" fill="none"
          stroke={i ? mint : '#173d4b'} strokeWidth="12" strokeLinecap="round" transform="rotate(135 260 134)"
          strokeDasharray={`${ratio*.75} 1`} opacity={i && !progress ? 0 : 1} className={i ? 'scene-glow' : ''} />)}
        {progress > 0 && <g transform={`translate(${polar((progress-.5)*Math.PI*1.5,91).join(' ')})`}>
          <circle r="9" fill={mint} opacity=".5" className="orb-ping"/>
          <circle r="5" fill="#e6fff9"/>
        </g>}
        <text x="260" y="220" fill="#a7c8da" textAnchor="middle" fontSize="17">{values[2]} / {total}건</text>
      </>}
    </svg>
  );
}

export function OrbSceneReport({scene, zoom, operations: ops, weather, weatherSite, loading, onPhoto, onCases, onWeather}: Props) {
  const photo = (label: string, key: Exclude<PhotoView,'all'>, color: string): Row =>
    ({label, value: ops[key].length, unit: '건', color, open: () => onPhoto(key)});
  const cases = (label: string, key: 'stopped'|'reviews'|'actions'|'working'|'recheck'|'closed', color: string): Row =>
    ({label, value: ops[key].length, unit: '건', color, open: () => onCases(key === 'reviews' ? 'investigations' : key)});
  const wind = (label: string, value: number | undefined, unit: string, color: string): Row =>
    ({label, value: value?.toFixed(1) ?? '—', unit, color, open: onWeather});
  const rows = scene === 1 ? [photo('검토 대기','pending', cyan), photo('보완 요청','revise', gold), photo('검토 완료','verified',mint)] :
    scene === 2 ? [cases('작업중지','stopped',rose), cases('사고조사','reviews',violet), cases('후속 조치','actions',gold)] :
    scene === 3 ? [wind('기온',weather?.temperatureC,'℃',gold), wind('풍속',weather?.windSpeedMs,'m/s',cyan), wind('강수량',weather?.precipitationMm,'mm',mint)] :
    [cases('조치 중','working',gold), cases('재점검 대기','recheck',cyan), cases('종결','closed',mint)];
  const total = scene === 3 ? 0 : rows.reduce((n,r) => n + Number(r.value), 0);
  const progress = scene === 4 && total ? ops.closed.length / total : 0;
  const heading = ['', '점검 사진', '미결 분포', '현장 기상', '조치 흐름'][scene];
  const caption = scene === 1 ? (ops.pending.length ? '먼저 접수된 사진부터 검토' : '검토 대기 없음') :
    scene === 2 ? '사고조사와 현장 조치' :
    scene === 3 ? weather ? (weatherSite || weather.regionShortLabel) : loading ? '기상 자료 수신 중' : '최신 자료 없음' : '현장 조치 기록 기준';
  const metric = scene === 2 ? total : scene === 3 ? weather?.windGustMs.toFixed(1) ?? '—' :
    total ? Number((progress * 100).toFixed(1)) : '—';
  const detail = scene === 1 ? ops.pending[0] ? '첫 사진 · ' + ops.pending[0].siteName + ' · ' + ops.pending[0].equipmentLabel : '전체 사진 보기' :
    scene === 2 ? '전체 미결 목록 보기' :
    scene === 3 ? weather ? (weather.source === 'cache' ? '저장 자료' : '최근 수신') + ' · 경보 ' + ops.alerts.length + '곳 · 미수신 ' + ops.missing.length + '곳' :
      '미수신 ' + ops.missing.length + '곳 · 수신 상태 확인' :
    total ? '조치 기록 ' + total + '건 중 ' + ops.closed.length + '건 종결' : '등록된 조치 기록 없음';
  const go = scene === 1 ? () => onPhoto(ops.pending.length ? 'pending' : 'all') :
    scene === 2 ? () => onCases('open') : scene === 3 ? onWeather :
    () => onCases(ops.working.length ? 'working' : ops.recheck.length ? 'recheck' : 'closed');
  return (
    <section key={scene} data-scene-report={scene} className="scene-report" aria-label={heading}>
      <div className="scene-title">
        <span><OrbGlyph name={scene === 1 ? 'bars' : scene === 2 ? 'drum' : scene === 3 ? 'wave' : 'spiral'} />{heading}</span>
        <small>{caption}</small>
      </div>
      <div className="scene-figure">
        <div className="scene-scale" style={{transform: 'scale(' + zoom + ')'}}>
        <SceneArt scene={scene} rows={rows} progress={progress} weather={weather} />
        {scene !== 1 && <div className="scene-number">
          <span>{scene === 2 ? '미결 전체' : scene === 3 ? '돌풍' : '조치 종결률'}</span>
          <strong>{metric}<small>{scene === 2 ? '건' : scene === 3 ? 'm/s' : '%'}</small></strong>
        </div>}
          {scene === 1 ? rows.map((row,i) => (
            <button className="scene-hit" key={row.label} type="button" onClick={row.open}
              aria-label={row.label + ' 사진 열기'} style={{left: (i * 100 / 3) + '%', width:'33.333%'}} />
          )) : <button type="button" className="scene-hit" onClick={go} aria-label={heading + ' 상세 보기'} />}
        </div>
      </div>
      <div className="scene-legend">
        {rows.map(r => <button key={r.label} type="button" onClick={r.open}>
          <span><i style={{background:r.color}} />{r.label}</span>
          <strong>{r.value}<small>{r.unit}</small></strong>
        </button>)}
      </div>
      <button type="button" className="scene-link" onClick={go}>
        <span>{detail}</span><IconChevronRight size={16} />
      </button>
    </section>
  );
}
