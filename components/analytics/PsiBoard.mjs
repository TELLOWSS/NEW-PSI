import { crossView } from './PsiCross.mjs';
const symbols = {
    trend: 'M3 17 9 10l4 4 8-10M15 4h6v6',
    bars: 'M4 20V10m5 10V4m6 16V8m5 12v-6',
    check: 'M9 4H5a2 2 0 0 0-2 2v14h16v-7M8 10l4 4 9-10',
    pie: 'M11 3a9 9 0 1 0 10 10H11ZM15 2v7h7a9 9 0 0 0-7-7',
    repeat: 'M3 10a9 9 0 0 1 16-4l2 3m0-6v6h-6m6 5a9 9 0 0 1-16 4l-2-3m0 6v-6h6',
    sample: 'M4 4h5v5H4zM15 4h5v5h-5zM4 15h5v5H4zM15 15h5v5h-5z',
    layers: 'm12 3 10 5-10 5L2 8zM2 12l10 5 10-5M2 16l10 5 10-5',
    zoom: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',
    swap: 'M7 20V4l-4 4m4-4 4 4m6-4v16l4-4m-4 4-4-4',
    grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
    wave: 'M2 13h4l3-9 5 16 3-11 2 4h3',
    sun: 'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 2v2M12 20v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M5 19l1.4-1.4M17.6 6.4 19 5',
    moon: 'M20 15A9 9 0 0 1 9 3a9 9 0 1 0 11 12Z',
    prev: 'm15 5-7 7 7 7',
    next: 'm9 5 7 7-7 7',
    expand: 'M8 4H4v4m12-4h4v4M4 16v4h4m8 0h4v-4',
    date: 'M3 5h18v16H3ZM7 3v4m10-4v4M3 10h18M7 14h2m3 0h2m3 0h1m-11 3h2m3 0h2',
    close: 'm5 5 14 14M19 5 5 19',
    arrow: 'M6 18 18 6M6 6h12v12',
    table: 'M3 4h18v16H3zM3 10h18M3 15h18M10 10v10',
};
const ico = (name) =>
    '<svg viewBox="0 0 24 24" aria-hidden="true" class="icon"><path d="' + symbols[name] + '"/></svg>';
const numberHTML = (v) => v.replace(/(%p|%|명|건|쌍)$/, '<small>$1</small>');
const chip = (text, c) => '<span class="chip" style="--t:' + c + '">' + text + '</span>';
const legend = (c, label) => '<span class="legend" style="--t:' + c + '">' + label + '</span>';
function syncCursor(page, mode) {
    const canvases = [...page.querySelectorAll('.grid [data-shape="time"]')];
    const clear = () =>
        canvases.forEach((c) => {
            c.querySelector('.cursor')?.setAttribute('visibility', 'hidden');
            c.parentElement.querySelector('.bubble')?.remove();
        });
    for (const el of canvases) {
        el.onpointermove = (e) => {
            if (e.pointerType === 'touch' || !el._measure || el.clientWidth < 260) return;
            const x = e.clientX - el.getBoundingClientRect().left;
            const pts = el._measure.xpoints;
            const ix = pts.reduce((a, b, i) => (Math.abs(b - x) < Math.abs(pts[a] - x) ? i : a), 0);
            for (const c of canvases) {
                if (!c._measure) continue;
                const { dates, xpoints, unit, series, type } = c._measure,
                    cx = xpoints[ix],
                    cursor = c.querySelector('.cursor');
                if (!cursor || cx == null) continue;
                cursor.setAttribute('transform', 'translate(' + cx + ' 0)');
                cursor.setAttribute('visibility', 'visible');
                const bubble = c.parentElement.querySelector('.bubble') || document.createElement('span');
                const index = Number(c.closest('.card').dataset.n);
                bubble.className = 'bubble';
                const suffix = unit === '%' ? '%' : (mode ? [3, 5, 7].includes(index) : index === 8) ? '%p' : '건';
                bubble.innerHTML =
                    '<b>' +
                    dates[ix].slice(5).replace('-', '.') +
                    '</b>' +
                    series
                        .map(([values, c]) => {
                            const v = values[ix];
                            return (
                                '<span style="color:' +
                                (type === 'delta' && v < 0 ? coral : c) +
                                '">' +
                                (v == null ? '—' : (suffix === '건' ? fmt(v) : num(v)) + suffix) +
                                '</span>'
                            );
                        })
                        .join('');
                c.parentElement.append(bubble);
                bubble.style.left =
                    (cx < c.clientWidth / 2
                        ? Math.min(cx + 9, c.clientWidth - bubble.offsetWidth)
                        : Math.max(0, cx - bubble.offsetWidth - 9)) + 'px';
            }
        };
        el.onpointerleave = clear;
    }
}

const sum = (a) => a.reduce((v, w) => v + w, 0),
    fmt = (n) => (n == null ? '—' : n.toLocaleString('ko-KR')),
    ratio = (n, d) => (d > 0 && n != null ? (n * 100) / d : null);
const pct = (n) => (n == null ? '—' : n.toFixed(1) + '%'),
    pp = (n) => (n == null ? '—' : (n > 0 ? '+' : '') + n.toFixed(1) + '%p'),
    num = (n) => (n == null ? '—' : n.toFixed(1));
const label = (x, y, t, c = pale, a = 'middle', extra = '') =>
    '<text x="' + x + '" y="' + y + '" fill="' + c + '" text-anchor="' + a + '" ' + extra + '>' + t + '</text>';
const path = (d, c, w = 2, extra = '') =>
    '<path d="' +
    d +
    '" fill="none" stroke="' +
    c +
    '" stroke-linecap="round" stroke-linejoin="round" stroke-width="' +
    w +
    '" ' +
    extra +
    '/>';
const dot = (x, y, r, c) => '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="' + c + '"/>';
const rect = (x, y, w, h, c, r = 2) =>
    '<rect x="' +
    x +
    '" y="' +
    y +
    '" width="' +
    Math.max(0, w) +
    '" height="' +
    Math.max(0, h) +
    '" fill="' +
    c +
    '" rx="' +
    r +
    '"/>';
const svg = (body) => '<svg aria-hidden="true" viewBox="0 0 390 116">' + body + '</svg>';
const empty = (msg = '비교 가능한 기록 없음') => '<span class="muted">' + msg + '</span>';
const tbl = (cols, rows, idx = -1) =>
    '<div class="scroll"><table><thead><tr>' +
    cols.map((x) => '<th>' + x + '</th>').join('') +
    '</tr></thead><tbody>' +
    rows
        .map(
            (r, i) =>
                '<tr class="' + (i === idx ? 'sel' : '') + '">' + r.map((x) => '<td>' + x + '</td>').join('') + '</tr>',
        )
        .join('') +
    '</tbody></table></div>';
const blue = 'var(--blue)',
    mint = 'var(--mint)',
    gold = 'var(--gold)',
    lilac = 'var(--violet)',
    coral = 'var(--red)',
    pale = 'var(--muted)',
    line = 'var(--grid)',
    base = 'var(--panel)';
let figureId = 0;
const model = (kind, props) =>
    '<span class="canvas" data-shape="' +
    kind +
    '" data-model="' +
    encodeURIComponent(JSON.stringify(props)) +
    '"></span>';
function chart(rows, series, lo = 0, hi = 100, type = 'line', unit = '%') {
    if (!rows.length || !series.some(([a]) => a.some((v) => v != null))) return empty();
    return model('time', {
        dates: rows.map((r) => r.day),
        forms: rows.map((r) => r.form || ''),
        series,
        lo,
        hi,
        type,
        unit,
    });
}
function bars(names, values, colors, total, percent = false) {
    if (!total || values.some((v) => v == null)) return empty();
    return model('bars', { names, values, colors, total, percent });
}
function ring(names, values, colors) {
    return sum(values) ? model('ring', { names, values, colors }) : empty();
}
function paint(el) {
    const w = el.clientWidth,
        h = el.clientHeight;
    if (!w || !h) return;
    el._size = w + 'x' + h;
    const small = el.closest('.card') && w < 260 && !el.closest('.large');
    const m = JSON.parse(decodeURIComponent(el.dataset.model)),
        kind = el.dataset.shape;
    const id = 'fig' + ++figureId + '-',
        fs = small ? 10 : Math.min(16, Math.max(11, Math.round(w / 34), Math.floor(h / 11)));
    const defs = [];
    const gradient = (c, j, horiz = false, a = 0.95, b = 0.12) => {
        const k = id + j;
        defs.push(
            '<linearGradient id="' +
                k +
                '" x1="0" y1="0" x2="' +
                (horiz ? '1' : '0') +
                '" y2="' +
                (horiz ? '0' : '1') +
                '"><stop stop-color="' +
                c +
                '" stop-opacity="' +
                a +
                '"/><stop offset="1" stop-color="' +
                c +
                '" stop-opacity="' +
                b +
                '"/></linearGradient>',
        );
        return 'url(#' + k + ')';
    };
    const txt = (x, y, v, c = pale, anchor = 'middle', s = fs, weight = 500) =>
        '<text x="' +
        x +
        '" y="' +
        y +
        '" text-anchor="' +
        anchor +
        '" dominant-baseline="central" fill="' +
        c +
        '" style="font-size:' +
        s +
        'px;font-weight:' +
        weight +
        '">' +
        v +
        '</text>';
    let out = '';
    if (kind === 'time') {
        const { dates, forms = [], series, lo, hi, type, unit } = m,
            len = dates.length,
            bars = type !== 'line';
        const L = small ? 6 : fs * 3.15,
            R = w - (small ? 6 : fs * 1.45),
            top = small ? 5 : fs * 0.79,
            B = h - (small ? 6 : fs * 1.8);
        const pad = bars ? Math.min((R - L) / (len * 2), w * 0.068) : 0;
        const x = (i) => (len === 1 ? (L + R) / 2 : L + pad + ((R - L - 2 * pad) * i) / (len - 1)),
            y = (v) => B - ((B - top) * (v - lo)) / (hi - lo);
        const bw = Math.min(small ? 14 : 44, ((R - L) / len) * 0.48);
        const xpoints = dates.map((_, i) => x(i));
        el._measure = { ...m, xpoints };
        for (let v of [hi, lo < 0 ? 0 : (hi + lo) / 2, lo]) {
            out += path('M' + L + ' ' + y(v) + 'H' + R, line, 1, v === 0 ? '' : 'stroke-dasharray="2 5"');
            if (!small) out += txt(L - 8, y(v), Math.round(v) + unit, pale, 'end', fs - 1);
        }
        const skip = Math.max(1, Math.ceil((len * fs * 3.05) / (R - L)));
        dates.forEach((day, i) => {
            const same = dates.filter((d) => d.slice(5, 7) === day.slice(5, 7)).length > 1;
            const switched = i > 0 && forms[i] && forms[i - 1] && forms[i] !== forms[i - 1];
            if (switched) {
                const bx = (x(i - 1) + x(i)) / 2;
                out += path('M' + bx + ' ' + top + 'V' + B, gold, small ? 1.1 : 1.4, 'stroke-dasharray="3 3" opacity=".82"');
                if (!small) out += txt(Math.min(R - 14, bx + 3), Math.max(5, top - 4), forms[i], gold, 'start', Math.max(9, fs - 3), 700);
            }
            if (!small && (len - 1 - i) % skip === 0)
                out += txt(
                    x(i),
                    h - fs * 0.67,
                    (same ? day.slice(day.length===7?2:5).replace('-', '.') : Number(day.slice(5, 7)) + '월') + (switched ? '*' : ''),
                    i === len - 1 ? 'var(--ink)' : pale,
                    'middle',
                    fs - 1,
                    i === len - 1 ? 700 : 500,
                );
        });
        for (let j = 0; j < series.length; j++) {
            const [a, c] = series[j],
                stroke = small ? 1.65 : 2.55;
            if (bars) {
                const bg = gradient(c, 'bar', false, 1, 0.27),
                    neg = gradient(coral, 'neg', false, 0.45, 1);
                a.forEach((v, i) => {
                    if (v == null || v === 0) return;
                    const left = x(i) - bw / 2,
                        ht = Math.abs(y(v) - y(0)),
                        sy = Math.min(y(0), y(v)),
                        r = Math.min(bw * 0.22, ht / 2, 5);
                    out +=
                        '<g class="grow" style="transform-origin:' +
                        x(i) +
                        'px ' +
                        y(0) +
                        'px;animation-delay:' +
                        Math.min(i * 38, 220) +
                        'ms" opacity="' +
                        (i === len - 1 || type === 'delta' ? 1 : 0.76) +
                        '">';
                    out += rect(left, sy, bw, ht, v < 0 ? neg : bg, r);
                    if (ht > 4)
                        out += path(
                            'M' + (left + r) + ' ' + (y(v) + (v < 0 ? -1 : 1)) + 'h' + (bw - r * 2),
                            v < 0 ? coral : c,
                            1.5,
                        );
                    out += '</g>';
                });
            } else {
                let d = '',
                    p = '',
                    start = -1;
                const shade = gradient(c, 'area' + j, false, j ? 0.14 : 0.29, 0.005);
                for (let i = 0; i < len; i++) {
                    if (a[i] == null) continue;
                    if (start < 0) start = i;
                    d += (i === start ? 'M' : ' L') + x(i) + ' ' + y(a[i]);
                    if (i === len - 1 || a[i + 1] == null) {
                        if (start !== i) {
                            out +=
                                '<path d="' + d + ' L' + x(i) + ' ' + B + ' H' + x(start) + 'Z" fill="' + shade + '"/>';
                            out += path(d, c, stroke + 4, 'opacity=".07"');
                            out += path(d, c, stroke, j ? 'stroke-dasharray="5 5"' : '');
                        }
                        d = '';
                        start = -1;
                    }
                    const X = x(i),
                        Y = y(a[i]),
                        last = i === len - 1;
                    if (last)
                        p +=
                            '<circle cx="' +
                            X +
                            '" cy="' +
                            Y +
                            '" r="' +
                            (small ? 4.4 : 9) +
                            '" fill="' +
                            c +
                            '" opacity=".17"/>';
                    if (j)
                        p += rect(
                            X - (small ? 1.5 : 3.4),
                            Y - (small ? 1.5 : 3.4),
                            small ? 3 : 6.8,
                            small ? 3 : 6.8,
                            c,
                            1,
                        );
                    else
                        p +=
                            dot(X, Y, small ? 2.05 : last ? 5 : 3.7, c) +
                            dot(X, Y, small ? 0.86 : 2, last ? 'var(--point)' : base);
                }
                out += p;
            }
        }
        out +=
            '<g class="cursor" visibility="hidden"><path d="M0 ' +
            top +
            ' V' +
            B +
            '" stroke="var(--ink)" opacity=".72" stroke-dasharray="2 3"/><circle cy="' +
            B +
            '" r="3" fill="var(--ink)"/></g>';
    } else if (kind === 'lag') {
        const { V, low, high } = m,
            L = small ? 6 : fs * 3.2,
            R = small ? w - 7 : w - fs * 1.7,
            T = small ? 6 : 10,
            B = small ? h - 7 : h - fs * 1.9;
        const x = (v) => L + ((R - L) * (v - low)) / (high - low),
            y = (v) => B - ((B - T) * (v - low)) / (high - low);
        out +=
            path('M' + L + ' ' + T + 'V' + B + 'H' + R, line, 1) +
            path('M' + L + ' ' + B + 'L' + R + ' ' + T, pale, 1, 'stroke-dasharray="4 5"');
        if (!small)
            out +=
                txt(L - 6, T, high + '%', pale, 'end', fs - 1) +
                txt(L - 6, B, low + '%', pale, 'end', fs - 1) +
                txt(R, h - fs * 0.65, high + '%', pale, 'middle', fs - 1) +
                txt((L + R) / 2, h - fs * 0.65, '직전 회차 →', pale, 'middle', fs - 1);
        V.forEach((v, i) => {
            if (v == null || V[i - 1] == null) return;
            const cx = x(V[i - 1]),
                cy = y(v),
                c = i === V.length - 1 ? gold : lilac;
            out +=
                '<circle cx="' +
                cx +
                '" cy="' +
                cy +
                '" r="' +
                (small ? 5 : 10) +
                '" opacity=".15" fill="' +
                c +
                '"/>' +
                dot(cx, cy, small ? 2.7 : 5, c);
        });
    } else if (kind === 'bars') {
        const { names, values, colors, total, percent } = m;
        const L = small ? 2 : Math.max(fs * (names.length === 4 ? 6.2 : 5.2), w * 0.185),
            R = w - (small ? 2 : fs * (percent ? 4.8 : 4.1));
        const dy = h / names.length,
            th = Math.min(12, dy * 0.32),
            rr = th / 2;
        values.forEach((v, i) => {
            const Y = dy * (i + 0.5),
                vw = ((R - L) * v) / total,
                c = colors[i];
            if (!small) out += txt(2, Y, names[i], 'var(--muted)', 'start', fs);
            out += rect(L, Y - rr, R - L, th, 'var(--track)', rr);
            if (v > 0) {
                out +=
                    '<g class="sweep" style="transform-origin:' +
                    L +
                    'px 0;animation-delay:' +
                    i * 55 +
                    'ms">' +
                    rect(L, Y - rr, vw, th, gradient(c, i, true, 0.45, 1), Math.min(rr, vw / 2));
                if (percent) out += dot(L + vw, Y, rr + 2, c) + dot(L + vw, Y, rr * 0.48, base);
                out += '</g>';
            }
            if (!small) out += txt(w - 2, Y, percent ? pct(ratio(v, total)) : fmt(v), colors[i], 'end', fs + 1, 700);
        });
    } else if (kind === 'ring') {
        const { names, values, colors } = m,
            total = sum(values);
        const cx = small ? w / 2 : w * 0.19,
            cy = h / 2,
            r = Math.min(h * 0.385, w * (small ? 0.36 : 0.146)),
            th = r * 0.34;
        let angle = 0;
        out += '<g class="wheel" style="transform-origin:' + cx + 'px ' + cy + 'px">';
        values.forEach((v, i) => {
            if (!v) return;
            const percent = (v * 100) / total,
                arc = Math.max(0.02, percent - (v === total ? 0 : Math.min(0.78, percent * 0.18)));
            out +=
                '<circle cx="' +
                cx +
                '" cy="' +
                cy +
                '" r="' +
                r +
                '" pathLength="100" fill="none" transform="rotate(-90 ' +
                cx +
                ' ' +
                cy +
                ')" stroke="' +
                colors[i] +
                '" stroke-width="' +
                th +
                '" stroke-dasharray="' +
                arc +
                ' ' +
                (100 - arc) +
                '" stroke-dashoffset="' +
                -angle +
                '"/>';
            angle += percent;
        });
        out +=
            '</g>' +
            txt(cx, cy, fmt(total), 'var(--ink)', 'middle', Math.min(r * 0.54, (r * 2.1) / String(total).length), 700);
        if (!small)
            names.forEach((name, i) => {
                const Y = (h * (i + 0.5)) / names.length;
                out +=
                    dot(w * 0.405, Y, 4, colors[i]) +
                    txt(w * 0.405 + 13, Y, name, 'var(--muted)', 'start', fs) +
                    txt(w * 0.77, Y, fmt(values[i]), 'var(--ink)', 'end', fs, 600) +
                    txt(w - 2, Y, pct(ratio(values[i], total)), colors[i], 'end', fs, 600);
            });
    }
    el.innerHTML =
        '<svg width="100%" height="100%" aria-hidden="true" viewBox="0 0 ' +
        w +
        ' ' +
        h +
        '"><defs>' +
        defs.join('') +
        '</defs>' +
        out +
        '</svg>';
}
function hydrate(panel) {
    const observer = new ResizeObserver((entries) => {
        for (const { target } of entries)
            if (target.isConnected && target._size !== target.clientWidth + 'x' + target.clientHeight) paint(target);
    });
    panel.querySelectorAll('.canvas').forEach((el) => {
        paint(el);
        observer.observe(el);
    });
    return observer;
}
function colored(c, s) {
    return '<span style="color:' + c + '">' + s + '</span>';
}
const delta = (a, b) => (a == null || b == null ? null : a - b);
function calc(rows, key) {
    let smooth = null;
    return rows.map((r, i) => {
        const a = r[key],
            b = key === 'depth' ? (r.depthN ?? r.n) : key === 'joint' ? (r.jointN ?? r.n) : r.n;
        const v = ratio(a, b),
            before = smooth;
        smooth = v == null ? null : before == null ? v : 0.4 * v + 0.6 * before;
        let window = rows.slice(Math.max(0, i - 2), i + 1);
        const d = (q) => (key === 'depth' ? (q.depthN ?? q.n) : key === 'joint' ? (q.jointN ?? q.n) : q.n);
        const valid = window.length === 3 && window.every((q) => q[key] != null && d(q) > 0);
        let u = valid ? sum(window.map((q) => q[key])) : null,
            t = valid ? sum(window.map(d)) : null;
        return { v, a, b, smooth, avg: ratio(u, t), u, t, error: delta(v, before) };
    });
}
function recent(rows, index) {
    const last = rows[index];
    let pos = index;
    if (!['1차', '2차', '3차'].includes(last.form) || last.block || !last.n) return [last];
    while (
        pos > 0 &&
        rows[pos - 1].form === last.form &&
        rows[pos - 1].n &&
        rows[pos - 1].site === last.site &&
        !rows[pos - 1].block
    )
        pos--;
    return rows.slice(pos, index + 1);
}
function recentAllForms(rows, index) {
    const last = rows[index];
    let pos = index;
    if (!['1차', '2차', '3차'].includes(last.form) || last.block || !last.n) return [last];
    while (
        pos > 0 &&
        ['1차', '2차', '3차'].includes(rows[pos - 1].form) &&
        rows[pos - 1].n &&
        rows[pos - 1].site === last.site &&
        !rows[pos - 1].block
    )
        pos--;
    return rows.slice(pos, index + 1);
}
function guide() {
    let groups = [
        [
            ['이동평균', '적용', '같은 양식의 최근 3회 해당 건수와 전체 대상을 합산해 회차별 인원 차이를 반영합니다.'],
            ['지수평활', '적용', '직전 평활값 60%와 이번 실측 40%를 합칩니다. 계수는 탐색용 고정값입니다.'],
            ['AR 자기회귀', '진단만', '직전과 이번 값을 짝지어 봅니다. 시차 계수는 추정하지 않습니다.'],
            ['MA 이동평균 모형', '진단만', '직전 평활값과의 오차를 봅니다. MA 모형의 계수를 적합하지 않습니다.'],
            ['ARIMA', '진단만', '회차별 1차 차분만 봅니다. 예측 성능을 평가할 별도 기간이 필요합니다.'],
            ['SARIMA', '보류', '누락된 달이 있고 같은 양식의 연간 반복 주기가 충분하지 않습니다.'],
            [
                'VAR 벡터자기회귀',
                '진단만',
                '위험표현과 구체성의 동행 여부만 봅니다. 두 지표 사이의 영향은 추정하지 않습니다.',
            ],
            ['GARCH', '진단만', '절대 변화폭을 확인합니다. 변동성 모형을 추정하지 않습니다.'],
            ['상태공간 모형', '보류', '판독 오차와 실제 변화를 구별할 반복 검수 자료와 더 긴 시계열이 필요합니다.'],
        ],
        [
            ['카플란–마이어', '조건부', '처음 1·2단계인 사람이 재작성 중 처음 3단계를 보이는 회차를 추적합니다.'],
            ['로그순위 검정', '보류', '미리 정한 독립적인 비교집단과 사건 수, 추적 중단 사유를 확인해야 합니다.'],
            ['콕스 회귀', '보류', '공종과 경력 등 교란요인, 충분한 사건, 비례위험 가정 검토가 필요합니다.'],
            ['시간의존 콕스', '보류', '교육일·공종 변경일이 실제 재작성 시점과 연결돼야 합니다.'],
            ['경쟁위험', '보류', '현장 이탈 등 이후 관찰 가능성을 없애는 사건과 단순 미제출을 구분해야 합니다.'],
            ['와이블 모형', '보류', '회차 단위 사건의 시간 분포와 모형 가정을 먼저 검증해야 합니다.'],
            [
                '가속실패시간 모형',
                '보류',
                '동일 기준의 추적 기록과 공변량을 확보한 뒤 시간비 해석이 가능한지 검토합니다.',
            ],
            ['프레일티 모형', '보류', '팀별 공유 요인을 추정하려면 여러 팀의 안정된 식별자와 사건이 필요합니다.'],
            ['제한평균생존시간', '조건부', '최대 재작성 3회까지 최초 3단계 관찰 전의 평균 대기 회차를 추정합니다.'],
        ],
    ];
    return (
        groups
            .map(
                (a, i) =>
                    '<h3>' +
                    (i ? '재작성 중 첫 변화' : '회차별 변화') +
                    '</h3><div class="key">' +
                    a
                        .map(
                            ([n, s, d], j) =>
                                '<section><b><span>0' +
                                (j + 1) +
                                '</span>' +
                                n +
                                '</b><span>' +
                                s +
                                '</span>' +
                                d +
                                '</section>',
                        )
                        .join('') +
                    '</div>',
            )
            .join('') +
        '<p>방법 참고　Hyndman & Athanasopoulos, Forecasting: Principles and Practice, 3판, 8·9장. RMST는 제한 시점까지 미도달 곡선 아래 면적입니다. PMC9081686.</p>'
    );
}
export { calc, recent, recentAllForms };
export function mountBoard(root, rows, close, initialDay) {
    let idx = rows.some((r) => r.day === initialDay) ? rows.findIndex((r) => r.day === initialDay) : rows.length - 1,
        mode = 0,
        key = 'yes',
        large = false,
        includeCrossForm = null;
    if (!rows.length) {
        root.textContent = '집계할 회차가 없습니다.';
        return;
    }
    const ids = ['위험표현율', '구체성 3단계', '위험·행동 기재'];
    const keys = ['yes', 'depth', 'joint'];
    let cross = false;
    let daylight = false,
        canvasObserver,
        modalObserver;
    function draw() {
        let r = rows[idx],
            sameRs = recent(rows, idx),
            allRs = recentAllForms(rows, idx),
            canExpandForms = allRs.length > sameRs.length,
            useCrossForm = canExpandForms && (includeCrossForm === null ? sameRs.length === 1 : includeCrossForm),
            rs = useCrossForm ? allRs : sameRs,
            mixedForms = new Set(rs.map((x) => x.form)).size > 1,
            m = calc(rs, key),
            t = m.at(-1),
            data = [],
            V = m.map((x) => x.v),
            A = m.map((x) => x.avg),
            S = m.map((x) => x.smooth),
            E = m.map((x) => x.error),
            D = V.map((v, i) => delta(v, V[i - 1])),
            C = calc(rs, 'depth').map((x) => x.v),
            Y = calc(rs, 'yes').map((x) => x.v);
        let n = r.n,
            b = r.blank,
            z = n - r.yes;
        const latest = (a) => a.at(-1),
            at = (arr) => pct(latest(arr));
        const add = (title, val, color, graph, desc, info, table, meaning = '', plainGuide = '') =>
            data.push({ title, val, color, graph, desc, info, table, meaning, plainGuide });
        const axis = (list) => (list.filter((x) => x != null).every((x) => x >= 80) ? 80 : 0);
        const history = (k) =>
            tbl(
                ['회차', '양식', '해당', '판독', '비율', '최근 3회 합산'],
                calc(rs, k).map((p, i) => [
                    rs[i].day,
                    rs[i].form,
                    fmt(p.a),
                    fmt(p.b),
                    pct(p.v),
                    p.t ? p.u + ' / ' + p.t + ' · ' + pct(p.avg) : '—',
                ]),
                rs.length - 1,
            );
        const observation = mixedForms
            ? '참고 비교 모드: 같은 현장의 1·2·3차 회차를 연속 표시했습니다. 노란 세로 점선은 양식 전환 지점(1차 단어 · 2차 체크+단어 · 3차 체크)입니다. 엄격한 단일 양식 기준만 보려면 상단 ‘같은 양식만’을 누르세요.'
            : '추세 그래프는 선택 회차까지 같은 현장·양식의 연속 회차입니다. 가로축은 선택 회차 순서이며 빠진 달을 채우지 않습니다. 양식이 섞이거나 판독된 집계 대상이 없으면 추세를 끊습니다.';
        const exp =
            '위험표현은 체크 또는 위험 단어가 확인된 기록입니다. 두 조건을 충족해도 한 건으로 셉니다. 1차는 단어, 2차는 체크와 단어, 3차는 체크를 사용합니다. 번역에 체크 내용이 섞일 수 있어 단어 검출을 자유 서술로 해석할 수 없습니다.';
        const pairTable = (names, a) =>
            tbl(
                ['변화', '대상', '비율'],
                a.map((v, i) => [names[i], fmt(v), pct(ratio(v, sum(a)))]),
            );
        const measures = r.w?.measures || [],
            names = ['상승', '유지', '하락'];
        const trend = (a, k) => chart(rs, [[a, k]], axis(a));
        const full = tbl(
            ['회차', '양식', '내용', '위험표현', '미확인', '백지'],
            rows.map((v) => [v.day, v.form, v.n, v.yes, v.n - v.yes, v.blank]),
            idx,
        );
        const stats = tbl(
            ['회차', '해당 / 전체', '실측', '3회 가중', '평활', '증감 %p', '평활 오차 %p'],
            m.map((p, i) => [
                rs[i].day,
                fmt(p.a) + ' / ' + fmt(p.b),
                pct(p.v),
                pct(p.avg),
                pct(p.smooth),
                pp(D[i]),
                pp(E[i]),
            ]),
            m.length - 1,
        );
        const w = r.w || {},
            change = (a) => pp(delta(a.at(-1), a.at(-2)));
        const explain =
            '각 기록의 기존 구체성 분류 중 3단계인 비율입니다. 양식과 분류 기준, 공종, 작성자 구성이 바뀌면 이 비율도 달라집니다. 개별 근로자의 이해도나 실천을 확정할 수 없습니다.';
        const sub = (a, k) => {
            let v = calc(rs, k).at(-1);
            return (
                fmt(v.a) + ' / ' + fmt(v.b) + '건　' + colored(a.at(-1) >= a.at(-2) ? mint : gold, '직전 ' + change(a))
            );
        };
        function pairs(j, label) {
            let p = measures[j],
                a = [p?.up || 0, p?.same || 0, p?.down || 0],
                L = j === 0 ? names : j === 1 ? ['증가', '동일', '감소'] : ['추가', '동일', '빠짐'];
            const pairMeanings = [
                '같은 근로자가 다시 쓸 때 내용이 더 구체적이 됐는지 비교',
                '같은 근로자가 첫 기록보다 더 다양한 위험을 찾았는지 비교',
                '첫 기록 대비 예방 행동을 추가로 챙겨 적은 변화',
            ];
            const pairGuides = [
                '동일 근로자의 첫 기록과 이번 기록을 비교해, 작성 구체성이 올라갔는지(초록), 유지됐는지(파랑), 떨어졌는지(빨강) 보여줍니다.',
                '동일 근로자가 다시 작성할 때, 첫 회차보다 더 여러 종류의 위험요인을 찾아 적었는지(증가·동일·감소) 보여줍니다.',
                '같은 근로자가 다시 작성할 때, 첫 회차에는 빠졌던 ‘예방 행동’을 이번에 추가로 적었는지(추가·동일·빠짐) 비교합니다.',
            ];
            add(
                label,
                sum(a) ? fmt(sum(a)) + '쌍' : '보류',
                mint,
                bars(L, a, [mint, blue, coral], sum(a)),
                sum(a)
                    ? '첫 기록 대비　' + a.map((q, i) => L[i] + ' ' + q).join(' · ')
                    : mixedForms
                      ? '같은 양식(' + r.form + ') 재작성 2회 이상부터 비교'
                      : '연결 가능한 두 기록 필요',
                '같은 현장·단일 작성자 ID·양식의 첫 회차와 선택 회차를 짝지어, 두 기록에서 모두 판독된 항목만 비교합니다. 회차 내 중복이나 판독 보류는 뺍니다. 위험 종류는 같은 분류를 한 번만 셉니다. 위험·행동 변화는 위험이 확인된 두 기록의 행동 기재 여부를 비교합니다.',
                pairTable(L, a),
                pairMeanings[j] || '',
                pairGuides[j] || '',
            );
        }
        if (!mode) {
            let avg = calc(rs, 'yes').map((x) => x.avg);
            add(
                ids[0],
                at(Y),
                blue,
                chart(
                    rs,
                    [
                        [Y, blue],
                        [avg, gold],
                    ],
                    axis(Y),
                ),
                r.yes + ' / ' + n + '건　' + colored(blue, '실측') + ' · ' + colored(gold, '3회 가중 ' + at(avg)),
                exp + ' 최근 세 회차의 해당 건수 합을 전체 판독 건수 합으로 나눕니다.',
                history('yes'),
                '위험을 체크·서술한 비율 (노란선: 최근 3회 흐름)',
                '근로자가 자기 작업의 위험요인을 체크하거나 글로 표시한 비율입니다. 파란 선은 해당 회차 실제 비율이고, 노란 점선은 최근 3회치를 합산해 일시적 흔들림을 줄인 평균 흐름입니다.',
            );
            add(
                ids[1],
                at(C),
                gold,
                chart(rs, [[C, gold]], 0, C.every((x) => x == null || x <= 40) ? 40 : 100, 'bar'),
                sub(C, 'depth'),
                explain,
                history('depth'),
                '위치·위험·행동을 구체적으로 적은 우수 기록 비율',
                '단순히 ‘조심’이 아니라 작업 위치·위험 원인·실천 행동을 구체적으로 적은 최고 단계(3단계) 기록의 비율입니다. 막대가 높을수록 위험성평가의 질이 높습니다.',
            );
            const J = calc(rs, 'joint').map((v) => v.v);
            add(
                ids[2],
                at(J),
                mint,
                trend(J, mint),
                sub(J, 'joint'),
                '위험을 읽을 수 있고 행동 기재 여부도 판독 가능한 기록 중 두 항목이 함께 있는 비율입니다. 3차에서는 개인 행동란을 사용합니다.',
                history('joint'),
                '위험과 예방 행동을 함께 짝지어 적은 비율',
                '위험요인을 찾아낸 것에서 끝나지 않고, 무엇을 어떻게 조심할지(예방 행동)까지 함께 적은 기록의 비율입니다.',
            );
            const mix = [r.co, r.wo, r.both, z],
                mn = ['체크만', '단어만', '둘 다', '미확인'];
            add(
                '위험표현 방식',
                fmt(n) + '건',
                lilac,
                ring(mn, mix, [blue, mint, lilac, gold]),
                r.form === '1차'
                    ? '1차 양식 · 체크 문항 없음'
                    : r.form === '3차'
                      ? '3차 양식 · 체크 기준'
                      : '체크만 ' + r.co + ' · 단어만 ' + r.wo + ' · 중복 ' + r.both + '건',
                exp + ' 미사용 항목의 0은 해당 양식의 구조에 따른 값입니다.',
                tbl(
                    ['회차', '양식', ...mn],
                    rs.map((x) => [x.day, x.form, x.co, x.wo, x.both, x.n - x.yes]),
                    rs.length - 1,
                ),
                '체크·직접 서술 중 어떤 방식으로 적었는지 구성',
                '근로자가 위험요인을 체크박스로 표시했는지, 직접 글로 적었는지, 둘 다 적었는지 한눈에 보는 도넛 그래프입니다. 노란색(미확인)이 많다면 원문 대조가 필요합니다.',
            );
            pairs(0, '재작성 구체성');
            pairs(1, '위험 종류 수 변화');
            {
                const total = measures[1] ? measures[1].up + measures[1].same + measures[1].down : 0;
                add(
                    '새 위험 종류',
                    pct(ratio(w.introduced, total)),
                    lilac,
                    total
                        ? ring(['새 종류 있음', '기존 종류만'], [w.introduced, total - w.introduced], [lilac, blue])
                        : empty(),
                    fmt(w.introduced) + ' / ' + fmt(total) + '쌍 · 첫 기록과 비교',
                    '두 기록에서 위험 종류를 확인한 쌍 중 첫 기록에 없던 종류가 하나 이상 있는 경우입니다. 작업 변경도 영향을 줍니다.',
                    tbl(
                        ['구분', '쌍'],
                        [
                            ['새 유형', w.introduced],
                            ['비교 가능', total],
                        ],
                    ),
                    '첫 기록에 없던 새로운 위험요인을 추가로 발견한 비율',
                    '이전에 적지 않았던 새로운 위험요인을 이번 회차에 추가로 찾아낸 비율입니다. 작업 공정 변화나 안전 인식 확장의 단서가 됩니다.',
                );
            }
            {
                const oi = w.opinionIntake;
                const a = [w.entered, w.confirmed, w.pending, w.unresolved].map((v) => v || 0),
                    l = ['건의란 기재', '건의 확인', '확인 대기', '재판독'];
                const hasOi = !!oi && oi.submitted > 0;
                const oiBars = hasOi
                    ? [
                          ['의견 청취', '긴급 확인', '개인 다짐', '없음 제외'],
                          [oi.proposals, oi.immediate, oi.personal, oi.none],
                          [blue, coral, mint, pale],
                      ]
                    : null;
                add(
                    hasOi && !w.third ? '근로자 의견 청취' : '개선 건의',
                    w.third
                        ? w.readable
                            ? w.confirmed + '건'
                            : '판독 보류'
                        : hasOi
                          ? oi.proposals + '건'
                          : '자료 없음',
                    gold,
                    w.third
                        ? bars(l, a, [blue, mint, gold, coral], w.third)
                        : hasOi
                          ? bars(oiBars[0], oiBars[1], oiBars[2], oi.submitted)
                          : empty('3차 양식 필요'),
                    w.third
                        ? '판독 ' +
                          w.readable +
                          '건' +
                          (hasOi ? ' · 1~3세대 의견 청취 ' + oi.proposals + '건(긴급 ' + oi.immediate + '건)' : ' · 기재와 확인은 중복 가능')
                        : hasOi
                          ? '제출 ' + oi.submitted + '건 · 긴급 ' + oi.immediate + '건 · 개인 다짐 ' + oi.personal + '건 분리'
                          : '선택 회차에 판독 가능한 3차 기록 없음',
                    w.third
                        ? '3차 양식의 건의란 기재와 실제 건의 확인을 구분합니다. 항목끼리 겹칠 수 있어 합산하지 않습니다. 확인 대기는 요청 없음과 구분합니다.'
                        : '1~2세대 기록에서도 AI 문맥 판별(추가 비용 0원)로 현장 개선 제안을 골라내고 개인 다짐은 따로 분리합니다.',
                    tbl(
                        ['구분', '건수'],
                        w.third
                            ? l
                                  .map((x, i) => [x, a[i]])
                                  .concat(
                                      hasOi
                                          ? [
                                                ['1~3세대 의견 청취', oi.proposals],
                                                ['긴급 현장확인', oi.immediate],
                                                ['개인 다짐 분리', oi.personal],
                                            ]
                                          : [],
                                  )
                            : hasOi
                              ? oiBars[0].map((x, i) => [x, oiBars[1][i]])
                              : l.map((x, i) => [x, a[i]]),
                    ),
                    w.third
                        ? '3차 양식 현장 건의 작성 및 관리자 확인 진행 현황'
                        : '1~2세대 수기 기록 내 근로자 의견 청취(제안·건의) 현황',
                    w.third
                        ? '3차 양식(PSI-RA-02)에서 근로자가 현장에 요청한 개선 건의가 얼마나 접수되고 관리자가 확인했는지 보여줍니다. ‘확인 대기’는 현장 검토가 필요한 항목입니다.'
                        : '수기 기록지 문장에서 현장 개선·안전 보강 요청을 AI 문맥 판별로 골라낸 결과입니다. 본인 주의 약속(개인 다짐)은 분리해 실제 현장 개선 건수를 한눈에 보여줍니다.',
                );
            }
            pairs(2, '위험·행동 변화');
        } else {
            const range = (a) => Math.max(4, Math.ceil(Math.max(...a.map((v) => Math.abs(v || 0))) / 2) * 2),
                low = axis(V);
            const diag = (name, v, c, g, d, n, table = stats, meaning = '', plainGuide = '') =>
                add(name, v, c, g, d, n, table, meaning, plainGuide);
            diag(
                '실측 비율',
                at(V),
                blue,
                trend(V, blue),
                fmt(t.a) + ' / ' + fmt(t.b) + '건 · ' + rs.length + '회 관측',
                [exp, explain, '두 항목을 함께 기재한 비율입니다. 실제 행동과는 별개입니다.'][keys.indexOf(key)],
                stats,
                '회차별로 실제 집계된 비율의 원래 흐름',
                '가공하지 않은 각 회차의 실제 비율을 시간 순서대로 이은 기본 그래프입니다.',
            );
            diag(
                '3회 이동평균',
                at(A),
                gold,
                chart(
                    rs,
                    [
                        [V, blue],
                        [A, gold],
                    ],
                    low,
                ),
                colored(blue, '실측') + ' · ' + colored(gold, '가중평균') + '　' + fmt(t.u) + ' / ' + fmt(t.t),
                '최근 3회 해당 건수 합 ÷ 최근 3회 전체 대상 건수 합입니다. 유효한 세 회차가 이어져야 계산합니다.',
                stats,
                '최근 3회치를 합쳐 들쑥날쑥을 줄인 평균 흐름',
                '한 번의 일시적 변동을 줄이기 위해 최근 3회 기록을 묶어 평균을 낸 추세선입니다. 파란 선(실측)이 노란 선(3회 평균) 위에 있으면 최근 흐름이 상승세입니다.',
            );
            diag(
                '지수평활',
                at(S),
                mint,
                chart(
                    rs,
                    [
                        [V, blue],
                        [S, mint],
                    ],
                    low,
                ),
                colored(blue, '실측') + ' · ' + colored(mint, '지수평활') + '　α = 0.40',
                '첫 회차 실측값에서 시작해 매회 0.4 × 이번 실측 + 0.6 × 직전 평활값으로 갱신합니다. 계수는 설명용으로 고정했습니다. 미래 예측값이 아닙니다.',
                stats,
                '최근 회차에 비중(40%)을 더 둔 부드러운 추세선',
                '과거 흐름(60%)과 가장 최근 회차(40%)를 섞어 추세를 부드럽게 보여줍니다. 최근 변화에 더 민감하게 반응하는 참고선이며 미래 예측은 아닙니다.',
            );
            diag(
                '전회 대비 차이',
                pp(latest(D)),
                gold,
                chart(rs, [[D, mint]], -range(D), range(D), 'delta', ''),
                '직전 회차 대비 증감 · 단위 %p',
                '이번 실측 − 직전 실측입니다. 인접 회차 차이만 계산했으며 ARIMA 모형은 적합하지 않았습니다.',
                stats,
                '바로 직전 회차보다 몇 %p 오르거나 내렸는지 표시',
                '바로 이전 회차와 비교한 증감(%p)입니다. 0선 위로 솟은 막대는 상승, 0선 아래 빨간 막대는 하락을 뜻합니다.',
            );
            const known = V.filter((v) => v != null);
            const pcount = V.filter((v, i) => v != null && V[i - 1] != null).length;
            const floor = Math.max(0, Math.floor((Math.min(...known) - 0.5) / 5) * 5);
            const ceil = Math.min(100, Math.ceil((Math.max(...known) + 0.5) / 5) * 5);
            diag(
                '직전과 이번',
                pcount + '쌍',
                lilac,
                pcount ? model('lag', { V, low: floor, high: ceil }) : empty(),
                '세로축은 이번 회차 · 대각선 위는 상승',
                '두 축 모두 ' +
                    (pcount
                        ? floor + '~' + ceil + '%입니다. 노란 점은 최신 회차의 비교입니다.'
                        : '비교할 값이 필요합니다.') +
                    ' 자기회귀 계수는 추정하지 않습니다.',
                stats,
                '점선(대각선) 위쪽에 찍힐수록 직전 회차보다 상승',
                '가로축은 직전 회차, 세로축은 이번 회차 비율입니다. 점이 가운데 대각선보다 위쪽에 있으면 직전보다 좋아졌고, 아래쪽에 있으면 낮아졌다는 뜻입니다. 노란 점이 이번 회차입니다.',
            );
            diag(
                '직전 평활값과 차이',
                pp(t.error),
                mint,
                chart(rs, [[E, mint]], -range(E), range(E), 'delta', ''),
                '실측 − 직전 평활값 · 단위 %p',
                '이번 실측과 직전 회차까지의 평활값이 얼마나 다른지 봅니다. MA 오차 모형을 적합한 결과는 아닙니다.',
                stats,
                '평소 흐름(추세선)보다 이번 회차가 유독 높았는지 확인',
                '직전까지 이어져 온 부드러운 평균 흐름과 이번 실측값의 차이(%p)입니다. 평소 추세를 크게 벗어난 특이 회차를 찾는 데 쓰입니다.',
            );
            diag(
                '두 지표 동행',
                at(C),
                gold,
                chart(rs, [
                    [Y, blue],
                    [C, gold],
                ]),
                colored(blue, '위험표현 ' + at(Y)) + '　' + colored(gold, '구체성 ' + at(C)) + ' · 고정',
                '두 지표를 동일한 축에 놓았습니다. 지표 선택과 무관합니다. 인과관계나 VAR 모형 결과를 뜻하지 않습니다.',
                tbl(
                    ['회차', '위험표현', '구체성 3단계'],
                    rs.map((x, i) => [x.day, pct(Y[i]), pct(C[i])]),
                    rs.length - 1,
                ),
                '위험표현율(파랑)과 구체성 3단계(노랑) 동시 비교',
                '‘위험을 표시한 비율(파란선)’과 ‘구체적으로 작성한 비율(노란선)’을 같은 화면에 겹쳐 비교합니다. 두 선이 같이 오르면 양과 질이 함께 좋아지고 있음을 뜻합니다.',
            );
            let abs = D.map((v) => (v == null ? null : Math.abs(v)));
            diag(
                '절대 변화폭',
                pp(latest(abs))?.replace('+', ''),
                lilac,
                chart(rs, [[abs, lilac]], 0, range(abs), 'bar', ''),
                '전회 차이의 절댓값 · 단위 %p',
                '상승과 하락의 방향을 빼고 변동 크기만 비교합니다. GARCH 추정이나 위험도 점수가 아닙니다.',
                stats,
                '방향 빼고 회차 간 흔들림 크기만 비교',
                '상승·하락 방향을 빼고 회차마다 비율이 얼마나 크게 요동쳤는지(변동 크기)만 막대로 보여줍니다. 막대가 낮아질수록 현장이 안정되고 있다는 신호입니다.',
            );
            const counts = m.map((x) => x.b);
            diag(
                '회차별 집계 대상 수',
                fmt(t.b) + '건',
                blue,
                chart(rs, [[counts, blue]], 0, Math.max(10, Math.ceil(Math.max(...counts) / 20) * 20), 'bar', ''),
                '집계 대상 합계 ' + fmt(sum(counts)) + '건 · 중복 참여 가능',
                '비율 계산의 기준이 되는 판독 완료 기록 수입니다. 같은 사람의 반복 제출이 있을 수 있어 고유 인원과 다릅니다.',
                stats,
                '비율 계산에 실제 포함된 회차별 판독 기록 건수',
                '각 회차에서 비율을 계산할 때 기준이 된 실제 판독 기록 수입니다. 막대가 너무 낮으면(표본이 적으면) 비율 변화가 과장돼 보일 수 있어 함께 확인해야 합니다.',
            );
        }

        const hints = mode
            ? [
                  '실측 · ' + rs.length + '회',
                  '최근 3회 합산',
                  '최근 가중 40%',
                  '증감 · %p',
                  '가로축은 직전',
                  '실측 − 평활',
                  '구체성 기준',
                  '증감의 절댓값',
                  '판독 기록 수',
              ]
            : [
                  r.yes + ' / ' + r.n + '건',
                  fmt(r.depth) + ' / ' + fmt(r.depthN ?? n) + '건',
                  fmt(r.joint) + ' / ' + fmt(r.jointN ?? n) + '건',
                  '표현 방식별',
                  '첫 기록 대비',
                  '첫 기록 대비',
                  '첫 기록 대비',
                  '3차 양식',
                  '첫 기록 대비',
              ];
        const options = rows
            .map(
                (v, i) =>
                    '<option value="' +
                    i +
                    '" ' +
                    (idx === i ? 'selected' : '') +
                    '>' +
                    v.day +
                    ' · ' +
                    v.form +
                    '</option>',
            )
            .join('');
        const page = root.querySelector('.page') || document.createElement('div');
        page.className =
            'page' +
            (large ? ' large' : '') +
            (daylight ? ' day' : '') +
            (mode ? ' series' : '') +
            (cross ? ' cross' : '');
        if (!page.parentNode) root.append(page);
        const titles = data.map((o) => o.title);
        const icons = mode
            ? ['wave', 'trend', 'layers', 'swap', 'sample', 'repeat', 'check', 'bars', 'table']
            : ['trend', 'bars', 'check', 'pie', 'repeat', 'sample', 'layers', 'zoom', 'swap'];
        const highlights = mode
            ? [m.map((v) => v.v), m.map((v) => v.avg), m.map((v) => v.smooth)]
            : [Y, C, calc(rs, 'joint').map((v) => v.v)];
        const details = (a, i) => {
            if (!mode && i === 0)
                return legend(blue, '실측') + legend(gold, '3회 가중 ' + at(calc(rs, 'yes').map((v) => v.avg)));
            if (!mode && i === 1) return '3단계 기록 / 판독 기록';
            if (!mode && i === 2) return '위험과 행동을 함께 기록';
            if (!mode && i === 3)
                return r.form === '2차' || r.form === '혼합' ? '체크와 단어가 모두 있어도 한 건으로 집계' : a.desc;
            return a.desc;
        };
        const markup = data
            .map((a, i) => {
                const first = i < 3;
                const diff = first ? delta(highlights[i].at(-1), highlights[i].at(-2)) : null;
                const accent = i === 3 && !mode ? lilac : a.color;
                const ratioHint = !mode && first ? '<span class="frac">' + hints[i] + '</span>' : '';
                let kpi = '<span class="kpi" style="--t:' + accent + '">' + numberHTML(a.val) + '</span>';
                const flag = first && diff != null ? chip(pp(diff), diff > 0 ? mint : diff < 0 ? coral : pale) : '';
                return (
                    '<button class="card" data-n="' +
                    i +
                    '" style="--accent:' +
                    accent +
                    ';--seq:' +
                    i +
                    '"><span class="cap"><span class="ct">' +
                    ico(icons[i]) +
                    '<strong>' +
                    titles[i] +
                    '</strong></span><span class="idx">0' +
                    (i + 1) +
                    '</span>' +
                    ico('arrow') +
                    '</span>' +
                    (a.meaning ? '<span class="meaning">' + a.meaning + '</span>' : '') +
                    '<span class="nums">' +
                    kpi +
                    ratioHint +
                    flag +
                    '</span><span class="viz">' +
                    a.graph +
                    '</span><span class="hint">' +
                    hints[i] +
                    '</span><span class="sub">' +
                    details(a, i) +
                    '</span></button>'
                );
            })
            .join('');
        const control = (name, title, disabled = false) =>
            '<button class="sq" id="' +
            name +
            '" aria-label="' +
            title +
            '" title="' +
            title +
            '" ' +
            (disabled ? 'disabled' : '') +
            '>' +
            ico(name) +
            '</button>';
        const tab = (id, label, name, on) =>
            '<button id="' + id + '" aria-pressed="' + on + '">' + ico(name) + label + '</button>';
        const help = (id, label, name) => '<button id="' + id + '">' + ico(name) + label + '</button>';
        const run = '선택 범위 집계';
        const formTitle =
            '<div class="switch">' +
            tab('view', '종합 비교', 'grid', !mode && !cross) +
            tab('cross', '교차분석', 'layers', cross) +
            tab('time', '시계열 분석', 'wave', !!mode) +
            '</div>';
        const dropdown = mode
            ? '<select id="metric" aria-label="분석 지표">' +
              ids
                  .map(
                      (x, i) =>
                          '<option value="' +
                          keys[i] +
                          '" ' +
                          (key === keys[i] ? 'selected' : '') +
                          '>' +
                          x +
                          '</option>',
                  )
                  .join('') +
              '</select>'
            : '';
        const interval = rs.length === 1 ? r.day : rs[0].day + ' — ' + r.day;
        const daynav =
            '<div class="daynav">' +
            control('prev', '이전 회차', idx === 0) +
            '<label>' +
            ico('date') +
            '<select id="date" aria-label="기준 회차">' +
            options +
            '</select></label>' +
            control('next', '다음 회차', idx === rows.length - 1) +
            '</div>';
        const summary =
            '<div class="counts">내용 <b>' +
            fmt(n) +
            '</b><i></i>백지 <b>' +
            b +
            '</b>' +
            (r.absent != null ? '<i></i>미제출 <b>' + r.absent + '</b>' : '') +
            '<span>건</span></div>';
        const theme =
            '<button id="theme" class="sq" aria-label="' +
            (daylight ? '어두운 화면' : '밝은 화면') +
            '" title="화면 밝기 전환">' +
            ico(daylight ? 'moon' : 'sun') +
            '</button>';
        const nav =
            '<nav>' +
            formTitle +
            (canExpandForms
                ? '<button id="formScope" aria-pressed="' +
                  useCrossForm +
                  '" title="양식이 달라도 같은 현장의 이전 월과 연속으로 참고 비교">' +
                  (useCrossForm ? '전체 양식 비교 · 참고' : '같은 양식만') +
                  '</button>'
                : '') +
            dropdown +
            summary +
            '<div class="tools">' +
            help('track', '재작성·건의', 'repeat') +
            help('methods', '18개 기법', 'layers') +
            help('source', '집계 근거', 'table') +
            '<button id="zoom">' +
            (large ? '한눈에' : '크게 보기') +
            '</button></div></nav>';
        const info = mode ? '작성 회차 순서 · 예측 제외' : '판독된 기록을 항목별로 비교';
        canvasObserver?.disconnect();
        modalObserver?.disconnect();
        page.innerHTML =
            '<header><div class="title"><div class="brand">PSI</div><h1>위험성평가 기록 분석</h1><small>' +
            run +
            '</small></div><div class="controls">' +
            daynav +
            theme +
            (close ? '<button class="sq" id="exit" aria-label="나가기">' + ico('close') + '</button>' : '') +
            '</div></header>' +
            nav +
            (cross ? crossView(rs.at(-2), r) : '<div class="grid">' + markup + '</div>') +
            '<div class="foot"><span><b>' +
            '선택 범위' +
            '</b>　' +
            interval +
            ' · ' +
            rs.length +
            '회　' +
            info +
            '</span><span class="help">' +
            ico('zoom') +
            '' +
            (cross ? '직전 회차와 선택 회차 비교' : '그래프 선택 시 쉬운 해석과 집계표 보기') +
            '</span></div><dialog aria-labelledby="figtitle"><div class="row"><h2 id="figtitle"></h2><button class="btn" aria-label="닫기">' +
            ico('close') +
            '</button></div><div class="inner"></div></dialog>';
        const q = (s) => page.querySelector(s),
            modal = q('dialog');
        page.querySelectorAll('button').forEach((button) => (button.type = 'button'));
        canvasObserver = hydrate(page);
        syncCursor(page, mode);
        q('#theme').onclick = () => {
            daylight = !daylight;
            draw();
            q('#theme').focus();
        };
        for (let name of ['prev', 'next'])
            q('#' + name).onclick = () => {
                idx += name === 'prev' ? -1 : 1;
                draw();
                q('#' + name).focus();
            };
        function open(title, html) {
            q('#figtitle').textContent = title;
            q('.inner').innerHTML = html;
            modal.showModal();
            modal.scrollTop = 0;
            modalObserver?.disconnect();
            modalObserver = hydrate(modal);
        }
        modal.onclose = () => {
            if (!modal.open) {
                modalObserver?.disconnect();
                q('.inner').replaceChildren();
            }
        };
        modal.onclick = (e) => {
            if (e.target === modal) {
                const b = modal.getBoundingClientRect();
                if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom)
                    modal.close();
            }
        };
        q('dialog button').onclick = () => modal.close();
        q('#date').onchange = (e) => {
            idx = Number(e.target.value);
            draw();
            q('#date').focus();
        };
        q('#cross').onclick = () => {
            cross = true;
            mode = 0;
            draw();
            q('#cross').focus();
        };
        q('#view').onclick = () => {
            cross = false;
            mode = 0;
            draw();
            q('#view').focus();
        };
        q('#time').onclick = () => {
            cross = false;
            mode = 1;
            draw();
            q('#time').focus();
        };
        if (q('#formScope'))
            q('#formScope').onclick = () => {
                includeCrossForm = !useCrossForm;
                draw();
                q('#formScope')?.focus();
            };
        q('#zoom').onclick = () => {
            large = !large;
            draw();
        };
        if (close) q('#exit').onclick = close;
        if (mode)
            q('#metric').onchange = (e) => {
                key = e.target.value;
                draw();
                q('#metric').focus();
            };
        page.querySelectorAll('.card').forEach(
            (el, i) =>
                (el.onclick = () => {
                    let a = data[i];
                    open(
                        a.title + '　' + a.val,
                        '<div class="enlarge"><div class="viz">' +
                            a.graph +
                            '</div><div class="sub">' +
                            a.desc +
                            '</div></div>' +
                            (a.plainGuide
                                ? '<div class="plain-guide"><b>이 그래프가 뜻하는 의미</b><p>' + a.plainGuide + '</p></div>'
                                : '') +
                            '<p class="note">' +
                            a.info +
                            '</p>' +
                            a.table +
                            ('<p>' + observation + '</p>'),
                    );
                }),
        );
        q('#methods').onclick = () =>
            open(
                '분석 기법과 적용 범위',
                '<p class="note">‘진단만’은 모형의 일부 아이디어를 이용한 기술통계입니다. ‘조건부’는 동일인 추적 자료와 검토가 필요한 기능으로, 재작성·건의에서 추적 가능한 자료에만 표시합니다.</p>' +
                    guide(),
            );
        q('#source').onclick = () =>
            open(
                '회차별 집계 근거',
                '<p class="note">현재 PSI 검토 범위의 회차별 집계입니다. 날짜 미확인과 검토 보류는 이전 화면의 집계 기준을 따릅니다. 백지 포함은 내용과 백지를 합친 값입니다.</p>' +
                    full +
                    '<p>' +
                    exp +
                    '</p><p>' +
                    observation +
                    '</p>' +
                    '',
            );
        q('#track').onclick = () => open('재작성과 개선 건의', track(w));
    }
    draw();
    return () => {
        canvasObserver?.disconnect();
        modalObserver?.disconnect();
    };
}
function track(w) {
    const c = w.follow;
    let out =
        '<p>같은 현장·양식·확인된 작성자 ID의 첫 기록과 선택 회차 비교입니다. 단위는 두 기록 모두 판독된 쌍입니다.</p>' +
        tbl(
            ['항목', '증가', '동일', '감소'],
            (w.measures || []).map((s, i) => [['구체성', '위험 종류', '위험·행동'][i], s.up, s.same, s.down]),
        ) +
        '<h3>개선 건의</h3><p>' +
        (w.third
            ? '3차 ' +
              w.third +
              '건 중 판독 ' +
              w.readable +
              '건, 기재 ' +
              w.entered +
              '건, 확인 ' +
              w.confirmed +
              '건, 확인 대기 ' +
              w.pending +
              '건, 재판독 ' +
              w.unresolved +
              '건입니다. 항목은 겹칠 수 있습니다.'
            : '선택 회차에 분석 가능한 3차 기록이 없습니다.') +
        '</p>' +
        (w.opinionIntake?.submitted
            ? '<h3>근로자 의견 청취 (1~3세대 통합)</h3><p>제출 ' +
              w.opinionIntake.submitted +
              '건 중 의견 청취(제안·건의) ' +
              w.opinionIntake.proposals +
              '건(긴급 현장확인 ' +
              w.opinionIntake.immediate +
              '건) · 개인 다짐 분리 ' +
              w.opinionIntake.personal +
              '건 · 없음·비제안 ' +
              w.opinionIntake.none +
              '건입니다.</p>'
            : '') +
        '<h3>처음으로 구체성 3단계를 적기까지</h3>';
    if (!c || !c.steps.length)
        return (
            out +
            '<p class="note">한 현장·한 양식으로 범위를 좁힌 뒤 마지막 회차에서 확인합니다. 첫 기록이 1~2단계이고 추적 가능한 재작성 자료가 필요합니다.</p>'
        );
    let X = (i) => 39 + (i * 317) / 3,
        d = 'M39 10',
        y = 10,
        last = 0;
    c.steps.forEach((s, i) => {
        y = 88 - 78 * s.s;
        d += 'H' + X(i + 1) + 'V' + y;
        last = s.s;
    });
    let g = svg(
        path('M39 10V88H356', line, 1) +
            '<path fill="#58e2c126" d="' +
            d +
            'V88H39Z"/>' +
            path(d, mint, 3) +
            label(36, 14, '100%', pale, 'end') +
            label(36, 90, '0%', pale, 'end') +
            label(39, 108, '시작') +
            c.steps.map((s, i) => label(X(i + 1), 108, i + 1 + '회')).join(''),
    );
    return (
        out +
        '<p>대상 ' +
        c.base +
        '명 중 첫 기록 후 추적 불가 ' +
        c.dropout +
        '명입니다. 첫 3회 재작성까지 표시합니다.</p><div class="enlarge"><div class="viz">' +
        g +
        '</div><div class="sub">카플란–마이어 · 아직 3단계를 적지 않은 추정 비율</div></div>' +
        tbl(
            ['재작성', '직전 대상', '첫 3단계', '중도절단', '미도달 추정'],
            c.steps.map((s, i) => [i + 1, s.n, s.d, s.c, pct(s.s * 100)]),
        ) +
        '<p class="note">3회 제한 평균 대기 회차　' +
        (c.rmst == null ? '추적 부족' : c.rmst.toFixed(2) + '회') +
        '</p><p>기준은 최초 1·2단계입니다. 첫 3단계에서 관찰을 끝내고 중복·단계 미확인 시 직전 회차에서 추적을 멈춥니다. 미도달 비율은 각 회차 (1 − 첫 도달 수 ÷ 직전 대상 수)의 누적 곱입니다. 3회 제한 평균은 시작과 1·2회 직후 미도달 비율의 합입니다. 중도탈락이 기록 수준과 관련되면 편향될 수 있습니다. 소수 표본의 추정은 탐색용입니다.</p>'
    );
}
