// PSI approved brand geometry. Never derived from or written to operating data.
export const PSI_RIDGE_PATH = "M5 34C5 17.3 17.8 5 34 5C44.8 5 53.7 10.2 59 18.7L51.2 24C47.4 17.8 41.1 14.5 34 14.5C22.7 14.5 14.5 22.6 14.5 34V55H5ZM19 35C19 25.7 25.8 19.2 35.2 19.2C40.6 19.2 45.3 21.8 48.1 25.7L40.5 31C39.2 29.5 37.4 28.6 35.2 28.6C31.3 28.6 28.5 31.3 28.5 35.2V55H19ZM33 43C33 37.6 37.8 33 43.5 33H57V42.5H46C43.7 42.5 42.5 43.8 42.5 46.1V55H33Z";
export const PSI_WORDMARK_PATH = "M0 0H40C52.6 0 59 7.1 59 19.7C59 32.2 52.4 39.1 40 39.1H13V63H0ZM13 11.5V27.6H38.4C44.2 27.6 46.1 25.1 46.1 19.6C46.1 14.2 44.2 11.5 38.4 11.5ZM92-.6C105-.6 114.4 3.3 120.2 9.3L112.4 17.1C107.8 13.3 100.4 10.9 92.3 10.9C83.7 10.9 79.5 13.6 79.5 17.8C79.5 22.1 84.6 23.6 95 26.1C109.8 29.6 121.3 33.8 121.3 45.9C121.3 57.5 111 63.6 93.8 63.6C80.9 63.6 69.5 59.5 63 52.3L71.2 44.5C76.8 49.2 84.7 52 93.6 52C102.8 52 108.2 49.7 108.2 45.5C108.2 41.1 102.3 39.4 91.4 36.8C77.2 33.4 66.4 29.2 66.4 17.5C66.4 6.2 76.8-.6 92-.6ZM131 0H144V63H131Z";
export const PSI_BRAND = Object.freeze({
    name: 'PSI',
    descriptor: '현장 위험관리 시스템',
    tagline: '한 줄에서, 현장 전체로.',
    hero: '위험을 적는 데서 끝내지 않는다.',
    fullName: 'Proactive Safety Intelligence',
    photo: 'PSI 사진점검',
    experience: '/psi',
    photoExperience: '/product',
    hq: '본사 위험관리',
    field: '현장 위험관리',
    forest: '#29473E',
    ink: '#202E2A',
    dark: '#172D27',
    paper: '#F9F7EE',
});
export function printPsiMarkSvg() {
    return '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 64 64" aria-hidden="true"><path fill="#151515" d="' + PSI_RIDGE_PATH + '"/></svg>';
}
