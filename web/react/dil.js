export const EN = document.documentElement.lang === 'en';
/** Sayfanın diline göre metin seçer. */
export const X = (tr, en) => EN ? en : tr;
