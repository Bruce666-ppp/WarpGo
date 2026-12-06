import { createContext, useContext } from 'react';
import en from './locales/en.json' with {type:'json'};
import zh from './locales/zh-Hant.json' with {type:'json'};
import { AU_LY, LIGHT_SECONDS } from './engines/geometry.ts';
import type { Body, Language, Names } from './types.ts';

export type Message = keyof typeof en;
export function makeI18n(lang: Language) {
  const strings = lang === 'en' ? en : zh;
  const locale = lang === 'en' ? 'en-HK' : 'zh-HK';
  const t = (key: Message, values?: Record<string,string | number>) =>
    strings[key]?.replace(/\{\{(\w+)\}\}/g,(_match,name: string) => String(values?.[name] ?? '')) ?? key;
  const n = (value: number, digits = 0) => new Intl.NumberFormat(locale,{maximumFractionDigits:digits}).format(value);
  const money = (cents: number, decimals = false) => {
    const sign = cents < 0 ? '−' : '';
    const value = Math.abs(cents);
    const whole = Math.floor(value / 100);
    const fraction = value % 100;
    return sign + '✦' + n(whole) + (decimals ? '.' + String(fraction).padStart(2,'0') : '');
  };
  const names = (names: Names) => lang === 'en' ? names.en : names.zh;
  const body = (value?: Body) => value ? (lang === 'en' ? value.officialName : value.chineseName) : '—';
  const sep = lang === 'en' ? ' ' : ' ';
  const dist = (ly: number, preferAU = false) => {
    if (ly >= .01 || ly === 0) return n(ly,ly < 100 ? 2 : 0) + sep + t('ly');
    const seconds = ly * LIGHT_SECONDS;
    if (preferAU && ly > AU_LY * .1) return n(ly / AU_LY,2) + sep + t('AU');
    if (seconds >= 3600) return n(seconds / 3600,2) + sep + t('lh');
    if (seconds >= 60) return n(seconds / 60,2) + sep + t('lm');
    return n(seconds,seconds < 10 ? 2 : 1) + sep + t('ls');
  };
  const duration = (minutes: number, short = false) => {
    const min = Math.max(0, Math.ceil(minutes - 1e-9));
    if (min >= 1440) return n(Math.floor(min / 1440)) + sep + t('day') + (short ? '' : ' ' + n(Math.floor((min % 1440) / 60)) + sep + t('hour'));
    if (min >= 60) return n(Math.floor(min / 60)) + sep + t('hour') + (short ? '' : ' ' + n(min % 60) + sep + t('minute'));
    return n(min) + sep + t('minute');
  };
  const date = (value: number) => new Intl.DateTimeFormat(locale,{dateStyle:'medium',timeStyle:'short'}).format(value);
  return {t,n,money,body,names,dist,duration,date,lang};
}
export const I18n = createContext(makeI18n('zh-Hant'));
export function useI18n() {return useContext(I18n);}
