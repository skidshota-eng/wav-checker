/*
 * wav-check.js — WAV file health checker (peak / DC offset / silence / clipping / length)
 * Pure JavaScript, no dependencies. Works in the browser and in Node.
 * Checks mirror the ones described in our Qiita article (Python stdlib version):
 * https://qiita.com/skidshota-eng/items/f1911ce6ad116d9e9dd7
 *
 * By AI HOLDING COMPANY. MIT License.
 */
(function (global) {
  'use strict';

  var SILENCE_AMP = 0.001; // -60 dBFS

  function readFourCC(view, offset) {
    return String.fromCharCode(
      view.getUint8(offset), view.getUint8(offset + 1),
      view.getUint8(offset + 2), view.getUint8(offset + 3)
    );
  }

  function parseWav(arrayBuffer) {
    var view = new DataView(arrayBuffer);
    if (arrayBuffer.byteLength < 44 || readFourCC(view, 0) !== 'RIFF' || readFourCC(view, 8) !== 'WAVE') {
      throw new Error('Not a WAV (RIFF/WAVE) file');
    }
    var fmt = null;
    var dataOffset = -1;
    var dataSize = 0;
    var offset = 12;
    while (offset + 8 <= arrayBuffer.byteLength) {
      var id = readFourCC(view, offset);
      var size = view.getUint32(offset + 4, true);
      var body = offset + 8;
      if (id === 'fmt ') {
        fmt = {
          audioFormat: view.getUint16(body, true),
          channels: view.getUint16(body + 2, true),
          sampleRate: view.getUint32(body + 4, true),
          bitsPerSample: view.getUint16(body + 14, true)
        };
      } else if (id === 'data') {
        dataOffset = body;
        dataSize = Math.min(size, arrayBuffer.byteLength - body);
        break;
      }
      offset = body + size + (size % 2); // chunks are word-aligned
    }
    if (!fmt) throw new Error('fmt chunk not found');
    if (dataOffset < 0) throw new Error('data chunk not found');
    return { fmt: fmt, view: view, dataOffset: dataOffset, dataSize: dataSize };
  }

  function decodeSamples(parsed) {
    var fmt = parsed.fmt;
    var bytesPerSample = Math.floor(fmt.bitsPerSample / 8);
    if (bytesPerSample === 0) throw new Error('Unsupported bits per sample: ' + fmt.bitsPerSample);
    var frameCount = Math.floor(parsed.dataSize / (bytesPerSample * fmt.channels));
    var frames = new Float32Array(frameCount); // per-frame max amplitude (for silence spans)
    var peak = 0;
    var sum = 0;
    var sampleCount = 0;
    var clipCount = 0; // samples inside clipped runs (see below)
    var clipRuns = 0;
    var silentFrames = 0;
    // Clipping means the waveform is flattened at the limit: several
    // consecutive samples stuck at the same full-scale value. A single
    // full-scale sample is just a peak, not clipping (pointed out by
    // @Florian on Qiita, 2026-12-02), so runs are tracked per channel.
    var runSign = [];
    var runLen = [];
    for (var c0 = 0; c0 < fmt.channels; c0++) { runSign.push(0); runLen.push(0); }

    function endRun(ch) {
      if (runLen[ch] >= 2) { clipRuns++; clipCount += runLen[ch]; }
      runSign[ch] = 0;
      runLen[ch] = 0;
    }

    function sampleAt(byteOffset) {
      if (fmt.audioFormat === 3) { // IEEE float
        return parsed.view.getFloat32(byteOffset, true);
      }
      if (fmt.bitsPerSample === 16) return parsed.view.getInt16(byteOffset, true) / 32768;
      if (fmt.bitsPerSample === 8) return (parsed.view.getUint8(byteOffset) - 128) / 128;
      if (fmt.bitsPerSample === 24) {
        var b = byteOffset;
        var v = parsed.view.getUint8(b) | (parsed.view.getUint8(b + 1) << 8) | (parsed.view.getUint8(b + 2) << 16);
        if (v & 0x800000) v -= 0x1000000;
        return v / 8388608;
      }
      if (fmt.bitsPerSample === 32) return parsed.view.getInt32(byteOffset, true) / 2147483648;
      throw new Error('Unsupported format: format=' + fmt.audioFormat + ' bits=' + fmt.bitsPerSample);
    }

    for (var f = 0; f < frameCount; f++) {
      var frameMax = 0;
      for (var ch = 0; ch < fmt.channels; ch++) {
        var byteOffset = parsed.dataOffset + (f * fmt.channels + ch) * bytesPerSample;
        var s = sampleAt(byteOffset);
        var a = Math.abs(s);
        if (a > peak) peak = a;
        if (a > frameMax) frameMax = a;
        if (a >= 0.999) {
          var sign = s >= 0 ? 1 : -1;
          if (runSign[ch] === sign) runLen[ch]++;
          else { endRun(ch); runSign[ch] = sign; runLen[ch] = 1; }
        } else {
          endRun(ch);
        }
        sum += s;
        sampleCount++;
      }
      frames[f] = frameMax;
      if (frameMax < SILENCE_AMP) silentFrames++;
    }
    for (var c1 = 0; c1 < fmt.channels; c1++) endRun(c1);

    var leadFrames = 0;
    while (leadFrames < frameCount && frames[leadFrames] < SILENCE_AMP) leadFrames++;
    var trailFrames = 0;
    while (trailFrames < frameCount && frames[frameCount - 1 - trailFrames] < SILENCE_AMP) trailFrames++;

    return {
      frameCount: frameCount,
      peak: peak,
      dcOffset: sampleCount ? sum / sampleCount : 0,
      clipCount: clipCount,
      clipRuns: clipRuns,
      silenceRatio: frameCount ? silentFrames / frameCount : 0,
      leadingSilenceMs: (leadFrames / fmt.sampleRate) * 1000,
      trailingSilenceMs: (trailFrames / fmt.sampleRate) * 1000
    };
  }

  function toDbfs(amp) {
    if (amp <= 0) return -Infinity;
    return 20 * Math.log10(amp);
  }

  function checkWav(arrayBuffer) {
    var parsed = parseWav(arrayBuffer);
    var stats = decodeSamples(parsed);
    var fmt = parsed.fmt;
    var peakDbfs = toDbfs(stats.peak);
    var issues = [];

    if (stats.clipRuns > 0) {
      issues.push({ level: 'error', code: 'clipping', message: 'Clipping: ' + stats.clipRuns + ' run(s), ' + stats.clipCount + ' sample(s) stuck at full scale consecutively. The waveform is likely distorted.' });
    }
    if (Math.abs(stats.dcOffset) > 0.01) {
      issues.push({ level: 'error', code: 'dc_offset', message: 'DC offset detected: ' + stats.dcOffset.toFixed(4) + ' (threshold 0.01). Remove DC before mastering.' });
    }
    if (stats.silenceRatio > 0.99) {
      issues.push({ level: 'error', code: 'silence', message: 'Almost entirely silent (' + (stats.silenceRatio * 100).toFixed(1) + '% below -60 dBFS).' });
    }
    if (peakDbfs < -30 && stats.silenceRatio <= 0.99) {
      issues.push({ level: 'warn', code: 'too_quiet', message: 'Very quiet: peak is ' + peakDbfs.toFixed(1) + ' dBFS.' });
    }
    if (stats.clipCount === 0 && peakDbfs > -0.3) {
      issues.push({ level: 'warn', code: 'near_full_scale', message: 'Peak is very close to 0 dBFS (' + peakDbfs.toFixed(2) + ' dBFS). Leave headroom if you plan further processing.' });
    }
    if (stats.leadingSilenceMs > 500) {
      issues.push({ level: 'warn', code: 'leading_silence', message: 'Leading silence: ' + Math.round(stats.leadingSilenceMs) + ' ms.' });
    }
    if (stats.trailingSilenceMs > 1000) {
      issues.push({ level: 'warn', code: 'trailing_silence', message: 'Trailing silence: ' + Math.round(stats.trailingSilenceMs) + ' ms.' });
    }

    return {
      format: {
        audioFormat: fmt.audioFormat === 3 ? 'IEEE float' : 'PCM',
        channels: fmt.channels,
        sampleRate: fmt.sampleRate,
        bitsPerSample: fmt.bitsPerSample
      },
      durationSec: stats.frameCount / fmt.sampleRate,
      peakDbfs: peakDbfs,
      dcOffset: stats.dcOffset,
      clipCount: stats.clipCount,
      clipRuns: stats.clipRuns,
      silenceRatio: stats.silenceRatio,
      leadingSilenceMs: stats.leadingSilenceMs,
      trailingSilenceMs: stats.trailingSilenceMs,
      issues: issues,
      ok: issues.filter(function (i) { return i.level === 'error'; }).length === 0
    };
  }

  var api = { checkWav: checkWav };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.WavCheck = api;
})(typeof window !== 'undefined' ? window : globalThis);
