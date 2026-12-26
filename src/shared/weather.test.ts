import { describe, expect, it } from 'vitest';
import { defaultWeatherUnitsForLocale } from './weather';

describe('defaultWeatherUnitsForLocale', () => {
  it('defaults Fahrenheit for US-style locales', () => {
    expect(defaultWeatherUnitsForLocale('en-US')).toBe('imperial');
    expect(defaultWeatherUnitsForLocale('en-LR')).toBe('imperial');
    expect(defaultWeatherUnitsForLocale('en-BS')).toBe('imperial');
  });

  it('defaults Celsius for most other locales', () => {
    expect(defaultWeatherUnitsForLocale('en-GB')).toBe('metric');
    expect(defaultWeatherUnitsForLocale('en-IN')).toBe('metric');
    expect(defaultWeatherUnitsForLocale('pt-PT')).toBe('metric');
    expect(defaultWeatherUnitsForLocale('ja-JP')).toBe('metric');
    expect(defaultWeatherUnitsForLocale('fr-FR')).toBe('metric');
  });

  it('falls back to the browser locale for invalid locales without throwing', () => {
    expect(['metric', 'imperial']).toContain(defaultWeatherUnitsForLocale('not a locale !!'));
  });
});
