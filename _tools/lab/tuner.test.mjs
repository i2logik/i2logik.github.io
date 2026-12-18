import assert from "node:assert/strict";
import test from "node:test";
import { pitch } from "../../assets/js/tuner.js";

function string(rate, frequency) {
  const length = 2 ** Math.ceil(Math.log2(rate * .06));
  return Float32Array.from({ length }, (_, i) => {
    const phase = 2 * Math.PI * i * frequency / rate;
    const wave = Math.sin(phase) + 1.3 * Math.sin(2 * phase) + .4 * Math.sin(3 * phase);
    return .25 * wave * Math.exp(-i / rate);
  });
}

for (const rate of [44100, 48000, 96000]) {
  test("the tuner recognises guitar strings and fretted notes at " + rate + " Hz", () => {
    for (const [name, midi] of [
      ["E1", 28], ["D2", 38], ["E2", 40], ["A2", 45], ["D3", 50], ["G3", 55],
      ["B3", 59], ["E4", 64], ["G♯4", 68], ["A4", 69], ["B5", 83], ["E6", 88]
    ]) {
      for (const cents of [-36, 0, 27]) {
        const target = 440 * 2 ** ((midi - 69 + cents / 100) / 12);
        const result = pitch(string(rate, target), rate);
        assert.equal(result?.name, name);
        assert.ok(Math.abs(result.cents - cents) <= 1, name + " at " + cents + " read " + result.cents);
      }
    }
  });
}

test("quiet input, DC and noise do not light the tuner", () => {
  const samples = new Float32Array(4096);
  assert.equal(pitch(samples, 48000), null);
  assert.equal(pitch(samples.fill(.2), 48000), null);
  assert.equal(pitch(string(48000, 110).map(value => value * .001), 48000), null);
  let seed = 135;
  assert.equal(pitch(samples.map(() => {
    seed = seed * 16807 % 2147483647;
    return seed / 2147483647 - .5;
  }), 48000), null);
});
