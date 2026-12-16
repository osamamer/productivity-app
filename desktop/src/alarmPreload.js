const { ipcRenderer } = require('electron');

ipcRenderer.once('alarm:ring', (_, alarm) => {
    const options = alarm.options;
    const field = document.querySelector('input');
    const snooze = document.querySelector('#snooze');
    const dismiss = document.querySelector('#dismiss');
    document.querySelector('h1').textContent = alarm.title;
    document.querySelector('p').textContent = alarm.body;
    field.hidden = options.challenge !== 'PHRASE';
    dismiss.disabled = !field.hidden;
    field.oninput = () => { dismiss.disabled = field.value.trim() !== 'I am awake'; };
    snooze.hidden = alarm.count >= options.maxSnoozes;
    snooze.textContent = 'Snooze ' + options.snoozeMinutes + ' min';
    snooze.onclick = () => ipcRenderer.send('alarm:action', 'snooze');
    dismiss.onclick = () => ipcRenderer.send('alarm:action', 'dismiss');

    const audio = new AudioContext();
    const master = audio.createGain();
    master.connect(audio.destination);
    master.gain.value = options.volume / 100 * 0.04;
    master.gain.linearRampToValueAtTime(options.volume / 100 * 0.45, audio.currentTime + options.riseSeconds);
    const notes = { CHIME: [660, 880], BEACON: [960, 640, 960], PULSE: [520, 520, 520], DAWN: [392, 494, 587, 784] };
    function play() {
        notes[options.sound].forEach((frequency, i) => {
            const start = audio.currentTime + i * 0.36;
            const tone = audio.createOscillator();
            const gain = audio.createGain();
            tone.frequency.value = frequency;
            gain.gain.setValueAtTime(0, start);
            gain.gain.linearRampToValueAtTime(1, start + 0.03);
            gain.gain.exponentialRampToValueAtTime(0.001, start + 0.65);
            tone.connect(gain).connect(master);
            tone.start(start);
            tone.stop(start + 0.7);
        });
    }
    void audio.resume();
    play();
    setInterval(play, 2000);
});
