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
        ' 초록(위험표현 확인) 비중이 넓을수록 실질 참여가 높고, 노랑·보라·회색(미확인·백지·미제출)은 원문 확인이나 계도 안내가 필요한 인원입니다.</p>'
    );
}
function opinionCrossView(previous, r) {
    const cur = r?.w?.opinionIntake;
    const prev = previous?.w?.opinionIntake;
    if (!cur?.submitted && !prev?.submitted) return '';
    const row = (label, desc, aN, aD, bN, bD) => {
        const a = value(aN, aD);
        const b = value(bN, bD);
        const diff = a.v == null || b.v == null ? null : (100 * (b.n * a.d - a.n * b.d)) / (b.d * a.d);
        return (
            '<tr><th>' +
            label +
            '<small class="cx-row-desc">' +
            desc +
            '</small></th><td>' +
            (aD > 0 ? cell(a) : '—') +
            '</td><td>' +
            (bD > 0 ? cell(b) : '—') +
            '</td><td style="color:var(--' +
            (diff > 0 ? 'mint' : diff < 0 ? 'red' : 'muted') +
            ')">' +
            signed(diff) +
            '</td></tr>'
        );
    };
    const cats = Object.entries(cur?.categories || {}).sort((a, b) => b[1] - a[1]);
    const maxCat = Math.max(1, ...cats.map(([, n]) => n));
    const catHtml = cats.length
        ? '<div class="cx-cats">' +
          cats
              .map(
                  ([label, n]) =>
                      '<div class="cx-cat"><span>' +
                      label +
                      '</span><div><i style="width:' +
                      Math.round((100 * n) / maxCat) +
                      '%"></i></div><b>' +
                      n +
                      '건</b></div>',
              )
              .join('') +
          '</div>'
        : '<p class="cx-empty-note">선택 회차에는 접수된 제안·건의 유형이 아직 없습니다.</p>';
    const aiCount = cur?.aiPrecomputed ?? 0;
    const fallbackCount = Math.max(0, (cur?.proposals ?? 0) - aiCount);
    return (
        '<div class="cx-grid cx-opinion"><article><h3>근로자 의견 청취 · 교차 비교 (1~3세대 통합)</h3><div class="scroll"><table><thead><tr><th>지표</th><th>직전</th><th>선택 회차</th><th>차이</th></tr></thead><tbody>' +
        row('의견 청취 (제안)', '제출 기록 중 현장 개선·건의 비율', prev?.proposals ?? 0, prev?.submitted ?? 0, cur?.proposals ?? 0, cur?.submitted ?? 0) +
        row('긴급 현장확인', '제안 중 즉시 확인 필요 비율', prev?.immediate ?? 0, prev?.proposals ?? 0, cur?.immediate ?? 0, cur?.proposals ?? 0) +
        row('개인 다짐 분리', '본인 주의·보호구 약속 (제안 제외)', prev?.personal ?? 0, prev?.submitted ?? 0, cur?.personal ?? 0, cur?.submitted ?? 0) +
        row('없음·비제안', '‘없음’·빈 건의 등 제외 비율', prev?.none ?? 0, prev?.submitted ?? 0, cur?.none ?? 0, cur?.submitted ?? 0) +
        '</tbody></table></div><p>1~3세대 수기 기록에서 AI 문맥 판별(' +
        aiCount +
        '건)과 3차 요청란·키워드 기준(' +
        fallbackCount +
        '건)을 합쳐 계산합니다. 개인 다짐은 제안에서 분리해 현장 개선 건수가 부풀려지지 않게 합니다.</p></article>' +
        '<article><h3>유형별 의견 청취 분포 (선택 회차 ' +
        (cur?.proposals ?? 0) +
        '건)</h3>' +
        catHtml +
        '<p>반복되는 유형과 긴급 항목은 다음 월간 계도 교육과 현장 우선 점검 항목으로 연결하세요.</p></article></div>'
    );
}
export function crossView(previous, r) {
    const { result, heading } = compareRates(previous, r);
    const names = ['내용 기준', '백지 포함', '전체 대상', '구체성 3단계', '위험·행동 기재'];
    const rowDescs = [
        '글·체크를 적은 기록 중 비율',
        '백지 제출까지 포함한 비율',
        '미제출까지 포함한 전체 비율',
        '위치·위험·행동을 구체적으로 적은 비율',
        '위험과 예방 행동을 함께 적은 비율',
    ];
    const [content, submitted, overall, depth] = result;
    const opposite = [submitted, overall].find((s) => s.diff * content.diff < 0);
    const guideText = !previous
        ? '같은 현장·양식의 직전 회차가 쌓이면 변화 비교가 자동으로 열립니다. 아래 항목으로 현재 회차의 실질 참여 구성을 먼저 확인하세요.'
        : opposite
          ? '글을 적은 기록의 비율과 백지·미제출을 포함한 전체 비율의 흐름이 서로 다릅니다. 백지나 미제출 인원이 늘어 착시가 생기지 않았는지 함께 확인하세요.'
          : content.diff * depth.diff < 0
            ? '위험을 표시한 비율과 구체적으로 적은 비율(3단계)의 방향이 다릅니다. 건수뿐 아니라 작성 내용의 깊이도 함께 살펴보세요.'
            : content.diff == null
              ? '비교 가능한 판독 기록이 부족해 변화 방향 판단을 보류합니다. 원문 확인 후 다시 비교하세요.'
              : content.diff === 0
                ? '글·체크를 적은 기록 중 위험표현 비율이 직전 회차와 같습니다. 백지·미제출 비중과 구체성 변화도 함께 확인하세요.'
                : content.diff > 0
                  ? '내용 기준 위험표현율이 직전보다 올랐습니다. 백지·미제출을 포함한 전체 비율과 구체성 3단계도 같이 올랐는지 확인하면 실질 개선 여부를 판단할 수 있습니다.'
                  : '내용 기준 위험표현율이 직전보다 내려갔습니다. 작업 조건 변화나 백지·미제출 증감 여부를 아래 분포표에서 함께 확인하세요.';
    const body = result
        .map(
            ({ a, b, diff }, i) =>
                '<tr><th>' +
                names[i] +
                '<small class="cx-row-desc">' +
                rowDescs[i] +
                '</small></th><td>' +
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
            ? previous.day +
              ' → ' +
              r.day +
              (previous.form !== r.form
                  ? ' · 양식 전환 참고 비교 (' + previous.form + ' → ' + r.form + ')'
                  : ' · 동일 현장·양식')
            : r.day + ' · 같은 현장과 양식의 연속 기록이 필요합니다.') +
        '</p></div><div class="cx-guide"><b>이 화면이 보여주는 의미</b><p>' +
        guideText +
        '</p></div><div class="cx-grid"><article><h3>집계 기준에 따른 변화</h3><div class="scroll"><table><thead><tr><th>지표</th><th>직전</th><th>선택 회차</th><th>차이</th></tr></thead><tbody>' +
        body +
        '</tbody></table></div>' +
        '<p>위 세 줄은 같은 위험표현 건수를 ‘작성 내용만 · 백지 포함 · 미제출 포함 전체’ 기준으로 각각 나눠 착시 여부를 비교합니다. 아래 두 줄은 해당 항목이 판독된 기록 기준이며, 차이는 반올림 전 원값으로 계산합니다.</p></article>' +
        '<article>' +
        splitView(r) +
        '</article></div>' +
        opinionCrossView(previous, r) +
        '<article class="cx-action"><div><h3>원본 확인</h3><p>' +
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
