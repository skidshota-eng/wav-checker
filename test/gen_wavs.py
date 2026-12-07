#!/usr/bin/env python3
"""Generate test WAV files: one healthy file and four with deliberate problems.
Mirrors the validation approach in our Qiita article (broken samples on purpose).
Usage: python3 gen_wavs.py  (writes .wav files next to this script)
"""
import math
import os
import struct
import wave

OUT = os.path.dirname(os.path.abspath(__file__))
SR = 44100


def write_wav(name, samples):
    path = os.path.join(OUT, name)
    with wave.open(path, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        frames = b"".join(
            struct.pack("<h", max(-32768, min(32767, int(round(s * 32767)))))
            for s in samples
        )
        w.writeframes(frames)
    print("wrote", path)


def sine(freq, seconds, amp, dc=0.0, fade_ms=5):
    n = int(SR * seconds)
    fade = int(SR * fade_ms / 1000)
    out = []
    for i in range(n):
        v = amp * math.sin(2 * math.pi * freq * i / SR) + dc
        if i < fade:
            v *= i / fade
        elif i >= n - fade:
            v *= (n - i) / fade
        out.append(v)
    return out


# Healthy: -6 dBFS sine with short fades
write_wav("ok.wav", sine(440, 1.0, 0.5))
# Clipping: amplitude above full scale gets hard-clipped on write
write_wav("clip.wav", sine(440, 1.0, 1.2, fade_ms=0))
# DC offset: +0.1 constant offset
write_wav("dc.wav", sine(440, 1.0, 0.4, dc=0.1))
# Silence: all zeros
write_wav("silent.wav", [0.0] * SR)
# Too quiet: peak around -40 dBFS
write_wav("quiet.wav", sine(440, 1.0, 0.01))
# Single full-scale sample: a peak, NOT clipping (no consecutive run)
_peak = sine(440, 1.0, 0.5)
_peak[len(_peak) // 2] = 1.0
write_wav("peak.wav", _peak)
