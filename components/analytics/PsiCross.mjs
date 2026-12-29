// Presentation accepts only numeric aggregates and previously validated dates.
const rate = (num, den) => (den > 0 && num != null ? (100 * num) / den : null);
const percent = (v) => (v == null ? '—' : v.toFixed(1) + '%');
const signed = (v) =>
    v == null
        ? '—'
        : Math.abs(v) > 0 && Math.abs(v) < 0.05
          ? (v > 0 ? '+' : '−') + '<0.05%p'
          : (v > 0 ? '+' : '') + v.toFixed(1) + '%p';
const value = (n, d) => ({ n, d, v: rate(n, d) });
function rates(r) {
    if (!r) return [];
    const full = r.absent != null && !r.other ? r.n + r.blank + r.absent : null;
    return [
        value(r.yes, r.n),
        value(r.yes, r.n + r.blank),
        value(r.yes, full),
        value(r.depth, r.depthN),
        value(r.joint, r.jointN),
    ];
}
export function compareRates(previous, current) {
    const before = rates(previous);
    const result = rates(current).map((b, i) => {
        const a = before[i];
        const diff = a?.v == null || b.v == null ? null : (100 * (b.n * a.d - a.n * b.d)) / (b.d * a.d);
        return { a, b, diff };
    });
    const [content, submitted, overall, depth] = result;
    const opposite = [submitted, overall].find((s) => s.diff * content.diff < 0);
    const heading = !previous
        ? '비교 가능한 직전 회차가 없습니다'
        : opposite
          ? '내용 기준과 ' + (opposite === submitted ? '백지 포함' : '전체 대상') + ' 기준의 방향이 다릅니다'
          : content.diff * depth.diff < 0
            ? '위험표현율과 구체성의 변화 방향이 다릅니다'
            : content.diff == null
              ? '위험표현율 비교 보류'
              : content.diff === 0
                ? '내용 기준 위험표현율이 같습니다'
                : '내용 기준 위험표현율이 ' + (content.diff > 0 ? '올랐습니다' : '내려갔습니다');
    return { result, heading };
}
function cell(x) {
    return x?.v == null ? '—' : percent(x.v) + '<small>' + x.n + ' / ' + x.d + '</small>';
}
function splitView(r) {
    const parts = [
        ['위험표현 확인', r.yes, 'mint'],
        ['표현 미확인', r.n - r.yes, 'gold'],
        ['백지', r.blank, 'violet'],
    ];
    if (r.other) parts.push(['판독 제외', r.other, 'neutral']);
    if (r.absent != null) parts.push(['미제출', r.absent, 'soft']);
    const total = parts.reduce((s, x) => s + x[1], 0);
    const tile = total > 0 && total <= 320;
    const plot = parts
        .map(([, n, c]) =>
            tile
                ? ('<i style="background:var(--' + c + ')"></i>').repeat(n)
                : '<i style="flex:' + n + ';background:var(--' + c + ')"></i>',
        )
        .join('');
    return (
        '<h3>' +
        (r.absent == null ? '선택 범위의 제출' : '미제출 포함 대상') +
        ' ' +
        total +
        '건</h3>' +
        '<div aria-hidden="true" class="' +
        (tile ? 'cx-dots' : 'cx-strip') +
        '">' +
        plot +
        '</div>' +
        '<div class="cx-key">' +
        parts
            .map(([label, n, c]) => '<span style="--dot:var(--' + c + ')">' + label + ' <b>' + n + '건</b></span>')
            .join('') +
        '</div>' +
        '<p>' +
        (tile ? '한 칸은 기록 한 건입니다. ' : '') +
        (r.absent == null
            ? '필터 적용, 미제출 행 미확인 또는 제외 기록이 있어 전체 대상 비율을 보류합니다.'
            : '전체 대상은 선택 자료에 등록된 제출과 미제출의 합계입니다.') +
        '</p>'
    );
}
export function crossView(previous, r) {
    const { result, heading } = compareRates(previous, r);
    const names = ['내용 기준', '백지 포함', '전체 대상', '구체성 3단계', '위험·행동 기재'];
    const body = result
        .map(
            ({ a, b, diff }, i) =>
                '<tr><th>' +
                names[i] +
                '</th><td>' +
                cell(a) +
                '</td><td>' +
                cell(b) +
                '</td><td style="color:var(--' +
                (diff > 0 ? 'mint' : diff < 0 ? 'red' : 'muted') +
                ')">' +
                signed(diff) +
                '</td></tr>',
        )
        .join('');
    const q = r.n - r.yes,
        w = r.w;
    const instruction =
        result[3].diff < 0
            ? '작업 상황과 위험 원인, 예방 행동을 한 문장으로 연결해 보도록 안내하세요.'
            : '다시 쓸 때 처음과 달라진 작업 조건과 새로 발견한 위험을 함께 적도록 안내하세요.';
    return (
        '<section class="cx"><div class="cx-title"><h2>' +
        heading +
        '</h2><p>' +
        (previous
            ? previous.day + ' → ' + r.day + ' · 동일 현장·양식'
            : r.day + ' · 같은 현장과 양식의 연속 기록이 필요합니다.') +
        '</p></div><div class="cx-grid"><article><h3>집계 기준에 따른 변화</h3><div class="scroll"><table><thead><tr><th>지표</th><th>직전</th><th>선택 회차</th><th>차이</th></tr></thead><tbody>' +
        body +
        '</tbody></table></div>' +
        '<p>앞 세 행은 위험표현 건수를 기준별 분모로 나눕니다. 백지 포함은 내용과 백지의 합계입니다. 아래 두 행은 각 항목 판독분이 분모입니다. 차이는 반올림 전 계산합니다.</p></article>' +
        '<article>' +
        splitView(r) +
        '</article></div><article class="cx-action"><div><h3>원본 확인</h3><p>' +
        (q + r.blank
            ? '표현 미확인 ' + q + '건과 백지 ' + r.blank + '건은 원문과 대조하세요.'
            : '현재 범위에서 미확인·백지로 집계된 기록이 없습니다.') +
        (w?.third
            ? ' 개선 건의 확인 ' + w.confirmed + '건 · 확인 대기 ' + w.pending + '건 · 재판독 ' + w.unresolved + '건.'
            : '') +
        '</p></div><div><h3>다음 재작성 지도</h3><p>' +
        instruction +
        ' 회차별 구성 차이가 있어 개인의 변화는 재작성 비교에서 확인하세요.</p></div></article></section>'
    );
}
