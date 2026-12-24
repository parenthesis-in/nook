export function craftedBreakLines(isBreak: boolean): string[] {
  if (isBreak) {
    return [
      'Rest is part of the work.',
      'Let your attention soften for a moment.',
      'Look far away. Unclench your jaw. Breathe.',
      'You showed up. Now let yourself pause.',
      'Nothing needs solving in this minute.',
    ];
  }
  return ['One thing at a time.', 'Begin before you feel ready.', 'Protect your attention.'];
}
