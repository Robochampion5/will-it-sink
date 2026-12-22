// "2026-12-22". Bangkok is 7 hours ahead of UTC all year.
export const bangkokDate = (ms: number): string => new Date(ms + 7 * 3_600_000).toISOString().slice(0, 10)
