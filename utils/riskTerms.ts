// Only Korean Q2 text or its Korean translation. A match is a lexical signal, not a diagnosis.
import { PSI_RA_02_Q2_OPTIONS } from './psiRa02V22';

const lexicon: Record<string, RegExp> = {
    fall: /추락|고소에서떨어|단부에서떨어|발판에서떨어/,
    'falling-object': /낙하|낙물|물체떨어|자재떨어/,
    caught: /협착|끼임|끼이|말림/,
    crushed: /깔림|깔리/,
    collapse: /붕괴|무너|도괴/,
    electric: /감전|누전/,
    fire: /화재|폭발|불티/,
    cut: /베임|찔림|절단|절상/,
    collision: /충돌|부딪|부딛|접촉사고/,
    asphyxia: /질식|산소부족|유해가스/,
    heat: /온열질환|열사병|열탈진|저체온|동상/,
    'slip-trip': /전도위험|미끄|넘어|걸려넘/,
};
export function riskTerms(q2: string) {
    return PSI_RA_02_Q2_OPTIONS.filter((o) => lexicon[o.key]?.test(q2)).map((o) => o.labelKo);
}
