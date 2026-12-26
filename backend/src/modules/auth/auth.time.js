const durationUnits = {
  ms: 1,
  s: 1_000,
  m: 60_000,
  h: 3_600_000,
  d: 86_400_000,
  w: 604_800_000,
  y: 31_536_000_000,
};

export function durationToMilliseconds(duration) {
  const match = /^([1-9]\d*)(ms|s|m|h|d|w|y)$/i.exec(duration);
  if (!match) {
    throw new Error("Invalid authentication token duration.");
  }

  const milliseconds = Number(match[1]) * durationUnits[match[2].toLowerCase()];
  if (!Number.isSafeInteger(milliseconds)) {
    throw new Error("Authentication token duration is too large.");
  }

  return milliseconds;
}
