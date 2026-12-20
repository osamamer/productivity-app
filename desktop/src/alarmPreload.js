const { ipcRenderer } = require('electron');

ipcRenderer.once('alarm:ring', (_, alarm) => {
    const options = alarm.options;
    const find = id => document.getElementById(id);
    const field = find('phrase');
    const snooze = find('snooze');
    const dismiss = find('dismiss');
    const showTime = () => {
        find('clock').textContent = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    };
    showTime();
    setInterval(showTime, 1000);
    find('title').textContent = alarm.title;
    find('kind').textContent = alarm.body || 'Alarm';
    field.hidden = options.challenge !== 'PHRASE';
    dismiss.disabled = !field.hidden;
    field.oninput = () => { dismiss.disabled = field.value.trim() !== 'I am awake'; };
    field.onkeydown = event => { if (event.key === 'Enter') dismiss.click(); };
    snooze.hidden = alarm.count >= options.maxSnoozes;
    snooze.textContent = 'Snooze ' + options.snoozeMinutes + ' min';
    snooze.onclick = () => ipcRenderer.send('alarm:action', 'snooze');
    dismiss.onclick = () => ipcRenderer.send('alarm:action', 'dismiss');
    if (!field.hidden) field.focus();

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
