/**
 * Lightweight Web Audio API synthesizer for preset Reel audio tracks.
 * Provides real audible preview in ReelsEditor, real audio mixing when
 * exporting trimmed Reels, and synchronized background playback on /reels.
 */

export interface ReelTrackPreset {
  id: string;
  title: string;
  artist: string;
  bpm: number;
  chords: number[][];
  wave: OscillatorType;
}

export const REEL_TRACK_PRESETS: ReelTrackPreset[] = [
  {
    id: "lofi-sunset",
    title: "Lo-Fi Sunset",
    artist: "Warm Tape",
    bpm: 78,
    chords: [
      [261.63, 329.63, 392.0, 493.88],
      [220.0, 261.63, 329.63, 392.0],
      [174.61, 220.0, 261.63, 349.23],
      [196.0, 246.94, 293.66, 392.0],
    ],
    wave: "triangle",
  },
  {
    id: "city-lights",
    title: "City Lights",
    artist: "Night Transit",
    bpm: 104,
    chords: [
      [293.66, 349.23, 440.0],
      [246.94, 293.66, 392.0],
      [261.63, 329.63, 392.0],
      [220.0, 277.18, 329.63],
    ],
    wave: "sine",
  },
  {
    id: "morning-acoustic",
    title: "Morning Acoustic",
    artist: "Sunday Room",
    bpm: 92,
    chords: [
      [329.63, 392.0, 493.88],
      [261.63, 329.63, 392.0],
      [196.0, 246.94, 293.66],
      [293.66, 369.99, 440.0],
    ],
    wave: "triangle",
  },
  {
    id: "midnight-synth",
    title: "Midnight Synth",
    artist: "Retro Wave",
    bpm: 112,
    chords: [
      [220.0, 261.63, 329.63],
      [174.61, 220.0, 261.63],
      [261.63, 329.63, 392.0],
      [196.0, 246.94, 293.66],
    ],
    wave: "sawtooth",
  },
  {
    id: "neon-drive",
    title: "Neon Drive",
    artist: "Tokyo Pulse",
    bpm: 118,
    chords: [
      [246.94, 293.66, 369.99],
      [196.0, 246.94, 293.66],
      [293.66, 369.99, 440.0],
      [220.0, 277.18, 329.63],
    ],
    wave: "sawtooth",
  },
];

export function findReelTrackByIdOrName(idOrName?: string | null): ReelTrackPreset | null {
  if (!idOrName) return null;
  const norm = idOrName.trim().toLowerCase();
  if (!norm || norm === "original" || norm.includes("original audio") || norm.includes("原声")) {
    return null;
  }
  return (
    REEL_TRACK_PRESETS.find(
      (t) =>
        t.id === norm ||
        norm.includes(t.title.toLowerCase()) ||
        norm.includes(t.artist.toLowerCase())
    ) || null
  );
}

export interface SynthPlaybackHandle {
  stop: () => void;
}

/**
 * Starts a soft looping musical groove routed to `destination` (defaults to ctx.destination).
 */
export function startReelTrackLoop(
  trackIdOrName: string,
  externalCtx?: AudioContext,
  externalDest?: AudioNode
): SynthPlaybackHandle | null {
  if (typeof window === "undefined") return null;
  const preset = findReelTrackByIdOrName(trackIdOrName);
  if (!preset) return null;

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;

  const ownsCtx = !externalCtx;
  const ctx = externalCtx || new AudioCtx();
  if (ctx.state === "suspended") {
    ctx.resume().catch(() => {});
  }

  const master = ctx.createGain();
  master.gain.value = 0.14;
  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = preset.wave === "sawtooth" ? 1100 : 1800;
  master.connect(filter);
  filter.connect(externalDest || ctx.destination);

  let step = 0;
  let stopped = false;
  const beatMs = Math.round((60 / preset.bpm) * 1000);

  const playStep = () => {
    if (stopped) return;
    const now = ctx.currentTime;
    const chord = preset.chords[Math.floor(step / 4) % preset.chords.length];
    const subBeat = step % 4;

    if (subBeat === 0) {
      // Soft chord pad
      chord.forEach((freq) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = preset.wave;
        osc.frequency.setValueAtTime(freq, now);
        g.gain.setValueAtTime(0.001, now);
        g.gain.exponentialRampToValueAtTime(0.18 / chord.length, now + 0.08);
        g.gain.exponentialRampToValueAtTime(0.001, now + (beatMs * 3.8) / 1000);
        osc.connect(g);
        g.connect(master);
        osc.start(now);
        osc.stop(now + (beatMs * 3.9) / 1000);
      });
    }

    // Gentle arpeggio pluck
    const arpFreq = chord[subBeat % chord.length] * 2;
    const arpOsc = ctx.createOscillator();
    const arpGain = ctx.createGain();
    arpOsc.type = "sine";
    arpOsc.frequency.setValueAtTime(arpFreq, now);
    arpGain.gain.setValueAtTime(0.001, now);
    arpGain.gain.exponentialRampToValueAtTime(0.12, now + 0.02);
    arpGain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    arpOsc.connect(arpGain);
    arpGain.connect(master);
    arpOsc.start(now);
    arpOsc.stop(now + 0.3);

    // Soft kick on beats 0 and 2
    if (subBeat === 0 || subBeat === 2) {
      const kick = ctx.createOscillator();
      const kg = ctx.createGain();
      kick.type = "sine";
      kick.frequency.setValueAtTime(115, now);
      kick.frequency.exponentialRampToValueAtTime(42, now + 0.12);
      kg.gain.setValueAtTime(0.35, now);
      kg.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      kick.connect(kg);
      kg.connect(master);
      kick.start(now);
      kick.stop(now + 0.18);
    }

    step += 1;
  };

  playStep();
  const timer = window.setInterval(playStep, beatMs);

  return {
    stop: () => {
      if (stopped) return;
      stopped = true;
      window.clearInterval(timer);
      try {
        master.disconnect();
        filter.disconnect();
      } catch {
        // ignore
      }
      if (ownsCtx) {
        ctx.close().catch(() => {});
      }
    },
  };
}
