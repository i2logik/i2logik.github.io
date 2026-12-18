const notes = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"];

export function pitch(samples, sampleRate) {
  const stride = Math.max(1, Math.floor(sampleRate / 24000));
  const rate = sampleRate / stride;
  const length = Math.floor(samples.length / stride / 2);
  let energy = 0;
  for (let i = 0; i < length; i++) energy += samples[i * stride] ** 2;
  if (energy < length * .000004) return null;

  const limit = Math.min(length, Math.ceil(rate / 38));
  let sum = 0;
  let left = 0;
  let centre = 0;
  for (let lag = 1; lag <= limit; lag++) {
    let right = 0;
    for (let i = 0; i < length; i++) {
      const delta = samples[i * stride] - samples[(i + lag) * stride];
      right += delta * delta;
    }
    const period = lag - 1;
    if (period >= rate / 1400 && centre * period < .14 * sum && centre < left && centre <= right) {
      const offset = (left - right) / (2 * (left + right - 2 * centre));
      const frequency = rate / (period + offset);
      const note = 69 + 12 * Math.log2(frequency / 440);
      const nearest = Math.round(note);
      return {
        name: notes[nearest % 12] + (Math.floor(nearest / 12) - 1),
        cents: Math.round((note - nearest) * 100),
        frequency
      };
    }
    sum += right;
    left = centre;
    centre = right;
  }
  return null;
}
