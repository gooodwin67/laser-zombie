export function createStreetAudio() {
  let audio;
  let noise;

  return {
    unlock() {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio) return;
      if (!audio) {
        audio = new Audio();
        noise = audio.createBuffer(1, audio.sampleRate, audio.sampleRate);
        const samples = noise.getChannelData(0);
        for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
      }
      audio.resume().catch(() => {});
    },
    play(kind, pan, distance) {
      if (audio?.state !== 'running') return;
      const now = audio.currentTime;
      const profiles = {
        step: [95, .13, .17], scrape: [340, .33, .12], knock: [220, .19, .22],
        stone: [840, .11, .18], metal: [1560, .27, .16], glass: [3100, .22, .14],
      };
      const [frequency, duration, volume] = profiles[kind];
      const source = kind === 'metal' ? audio.createOscillator() : audio.createBufferSource();
      const filter = audio.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = frequency;
      filter.Q.value = kind === 'glass' ? .8 : 1.4;
      if (kind === 'metal') {
        source.type = 'triangle';
        source.frequency.value = frequency;
      } else {
        source.buffer = noise;
      }
      const gain = audio.createGain();
      gain.gain.setValueAtTime(Math.max(.001, volume / (1 + distance * .24)), now);
      gain.gain.exponentialRampToValueAtTime(.0001, now + duration);
      const panner = audio.createStereoPanner?.();
      source.connect(filter).connect(gain);
      if (panner) {
        panner.pan.value = pan;
        gain.connect(panner).connect(audio.destination);
      } else {
        gain.connect(audio.destination);
      }
      if (kind === 'metal') source.start(now);
      else source.start(now, Math.random() * .5);
      source.stop(now + duration);
      source.onended = () => {
        source.disconnect();
        filter.disconnect();
        gain.disconnect();
        panner?.disconnect();
      };
    },
  };
}
