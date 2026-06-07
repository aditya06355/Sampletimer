/* -------------------------------------------------------------
 * AERO TIMER - APPLICATION LOGIC
 * High-performance, millisecond-accurate timer & audio engine
 * ------------------------------------------------------------- */

document.addEventListener('DOMContentLoaded', () => {
  
  /* ==========================================
   * 1. TAB ROUTING & NAVIGATION
   * ========================================== */
  const tabStopwatch = document.getElementById('tab-stopwatch');
  const tabInterval = document.getElementById('tab-interval');
  const panelStopwatch = document.getElementById('panel-stopwatch');
  const panelInterval = document.getElementById('panel-interval');

  function switchTab(target) {
    if (target === 'stopwatch') {
      tabStopwatch.classList.add('active');
      tabStopwatch.setAttribute('aria-selected', 'true');
      tabInterval.classList.remove('active');
      tabInterval.setAttribute('aria-selected', 'false');
      
      panelStopwatch.classList.add('active');
      panelInterval.classList.remove('active');
    } else {
      tabInterval.classList.add('active');
      tabInterval.setAttribute('aria-selected', 'true');
      tabStopwatch.classList.remove('active');
      tabStopwatch.setAttribute('aria-selected', 'false');
      
      panelInterval.classList.add('active');
      panelStopwatch.classList.remove('active');
    }
    // Initialize Web Audio Context on user tab clicks if suspended
    initAudioContext();
  }

  tabStopwatch.addEventListener('click', () => switchTab('stopwatch'));
  tabInterval.addEventListener('click', () => switchTab('interval'));


  /* ==========================================
   * 2. AUDIO & COACHING VOICE ENGINE
   * ========================================== */
  let audioCtx = null;

  function initAudioContext() {
    if (!audioCtx) {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume();
    }
  }

  /**
   * Generates a high-quality sound beep using browser oscillators
   * @param {number} frequency - Beep pitch (Hz)
   * @param {number} duration - Time length (seconds)
   * @param {string} type - Waveform (sine, triangle, square, sawtooth)
   */
  function playBeep(frequency, duration, type = 'sine') {
    if (!document.getElementById('opt-sound').checked) return;
    initAudioContext();

    try {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();

      osc.type = type;
      osc.frequency.setValueAtTime(frequency, audioCtx.currentTime);

      // Smooth gain envelope to prevent clicks
      gain.gain.setValueAtTime(0.001, audioCtx.currentTime);
      gain.gain.linearRampToValueAtTime(0.18, audioCtx.currentTime + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration - 0.02);

      osc.connect(gain);
      gain.connect(audioCtx.destination);

      osc.start();
      osc.stop(audioCtx.currentTime + duration);
    } catch (e) {
      console.warn('Web Audio sound creation failed:', e);
    }
  }

  /**
   * Synthesizes a referee whistle effect (multi-frequency osc + warble)
   */
  function playWhistle() {
    if (!document.getElementById('opt-sound').checked) return;
    initAudioContext();

    try {
      const duration = 0.8;
      const t = audioCtx.currentTime;

      // Primary oscillator
      const osc1 = audioCtx.createOscillator();
      const gainNode = audioCtx.createGain();
      
      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(1200, t);
      // Whistle vibrato frequency modulation
      osc1.frequency.linearRampToValueAtTime(1150, t + 0.1);
      osc1.frequency.linearRampToValueAtTime(1250, t + 0.3);
      osc1.frequency.linearRampToValueAtTime(1180, t + 0.6);
      osc1.frequency.linearRampToValueAtTime(1000, t + duration);

      // Vibrato effect using another oscillator
      const vibrato = audioCtx.createOscillator();
      const vibratoGain = audioCtx.createGain();
      vibrato.frequency.setValueAtTime(45, t); // fast warble
      vibratoGain.gain.setValueAtTime(40, t); // pitch shift range
      
      vibrato.connect(vibratoGain);
      vibratoGain.connect(osc1.frequency);
      
      // Secondary minor third harmony for typical pitch structure of a whistle
      const osc2 = audioCtx.createOscillator();
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(1440, t); // harmony pitch
      vibratoGain.connect(osc2.frequency);

      // Gain controls
      gainNode.gain.setValueAtTime(0.001, t);
      gainNode.gain.linearRampToValueAtTime(0.2, t + 0.05);
      gainNode.gain.linearRampToValueAtTime(0.2, t + 0.6);
      gainNode.gain.exponentialRampToValueAtTime(0.001, t + duration - 0.05);

      osc1.connect(gainNode);
      osc2.connect(gainNode);
      gainNode.connect(audioCtx.destination);

      vibrato.start(t);
      osc1.start(t);
      osc2.start(t);
      
      vibrato.stop(t + duration);
      osc1.stop(t + duration);
      osc2.stop(t + duration);
    } catch(e) {
      // Fallback to basic beep if complex nodes fail
      playBeep(900, 0.5, 'square');
    }
  }

  /**
   * Speaks text using browser Speech Synthesis (TTS)
   * @param {string} text - Message to say
   */
  function speakText(text) {
    if (!document.getElementById('opt-voice').checked) return;
    if ('speechSynthesis' in window) {
      // Clear current utterances to prevent cue lag in sports
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.rate = 1.15; // Energetic, fast coaching pace
      utterance.pitch = 1.0;
      window.speechSynthesis.speak(utterance);
    }
  }


  /* ==========================================
   * 3. STOPWATCH SYSTEM (Precise Frame Loops)
   * ========================================== */
  let swRunning = false;
  let swStartTime = 0;
  let swAccumulatedTime = 0;
  let swLapStartTime = 0;
  let swLapAccumulatedTime = 0;
  let swLastLapElapsed = 0;
  let swAnimationId = null;
  let swLaps = []; // array of { id, lapTime, splitTime }

  const swTimeDisplay = document.getElementById('sw-time');
  const swLapCurrentDisplay = document.getElementById('sw-lap-current');
  const swBtnStart = document.getElementById('sw-btn-start');
  const swBtnLap = document.getElementById('sw-btn-lap');
  const swBtnReset = document.getElementById('sw-btn-reset');
  const swBtnClearLaps = document.getElementById('sw-btn-clear-laps');
  const lapsList = document.getElementById('laps-list');
  const stopwatchProgressRing = document.getElementById('stopwatch-progress');
  const swLapStats = document.getElementById('sw-lap-stats');
  const swFastestLapNum = document.getElementById('fastest-lap-num');
  const swFastestLapVal = document.getElementById('fastest-lap-val');
  const swSlowestLapNum = document.getElementById('slowest-lap-num');
  const swSlowestLapVal = document.getElementById('slowest-lap-val');

  // SVG dash offset variables
  const strokeCircumference = 565.48; // 2 * PI * 90

  // Format milliseconds into MM:SS.CC (Centiseconds)
  function formatTimeMs(ms) {
    const totalSeconds = Math.floor(ms / 1000);
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    const centiseconds = Math.floor((ms % 1000) / 10);

    const pad = (num) => String(num).padStart(2, '0');
    return `${pad(minutes)}:${pad(seconds)}<span class="ms-part">.${pad(centiseconds)}</span>`;
  }

  function formatTimeMsPlain(ms) {
    const totalSeconds = Math.floor(ms / 1000);
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    const centiseconds = Math.floor((ms % 1000) / 10);

    const pad = (num) => String(num).padStart(2, '0');
    return `${pad(minutes)}:${pad(seconds)}.${pad(centiseconds)}`;
  }

  // Animation Frame loop for stopwatch display rendering
  function updateStopwatchLoop() {
    const now = performance.now();
    const swTotalElapsed = now - swStartTime + swAccumulatedTime;
    const currentLapDuration = swTotalElapsed - swLastLapElapsed;

    // Render large stopwatch timer
    swTimeDisplay.innerHTML = formatTimeMs(swTotalElapsed);
    
    // Render sub-display for current running lap
    const lapId = swLaps.length + 1;
    swLapCurrentDisplay.textContent = `LAP ${lapId} — ${formatTimeMsPlain(currentLapDuration)}`;

    // Animate the progress ring (completes one circle every 60 seconds)
    const currentSecPart = (swTotalElapsed % 60000) / 1000;
    const progressPercent = currentSecPart / 60;
    stopwatchProgressRing.style.strokeDashoffset = strokeCircumference - (progressPercent * strokeCircumference);

    if (swRunning) {
      swAnimationId = requestAnimationFrame(updateStopwatchLoop);
    }
  }

  function toggleStopwatch() {
    initAudioContext();
    if (!swRunning) {
      // Start stopwatch
      swRunning = true;
      swStartTime = performance.now();
      swAnimationId = requestAnimationFrame(updateStopwatchLoop);
      
      // Update UI button states
      swBtnStart.classList.add('btn-secondary');
      swBtnStart.classList.remove('btn-primary');
      swBtnStart.querySelector('.icon-play').classList.add('hidden');
      swBtnStart.querySelector('.icon-pause').classList.remove('hidden');
      swBtnStart.querySelector('.btn-text').textContent = 'PAUSE';

      swBtnLap.removeAttribute('disabled');
      swBtnReset.removeAttribute('disabled');
      swBtnClearLaps.removeAttribute('disabled');
      
      playBeep(600, 0.1);
    } else {
      // Pause stopwatch
      swRunning = false;
      cancelAnimationFrame(swAnimationId);
      swAccumulatedTime += performance.now() - swStartTime;

      // Update UI button states
      swBtnStart.classList.remove('btn-secondary');
      swBtnStart.classList.add('btn-primary');
      swBtnStart.querySelector('.icon-play').classList.remove('hidden');
      swBtnStart.querySelector('.icon-pause').classList.add('hidden');
      swBtnStart.querySelector('.btn-text').textContent = 'RESUME';
      
      swBtnLap.setAttribute('disabled', 'true');
      
      playBeep(500, 0.1);
    }
  }

  function recordLap() {
    if (!swRunning) return;
    initAudioContext();

    const now = performance.now();
    const swTotalElapsed = now - swStartTime + swAccumulatedTime;
    const lapTime = swTotalElapsed - swLastLapElapsed;

    const lapObj = {
      id: swLaps.length + 1,
      lapTime: lapTime,
      splitTime: swTotalElapsed
    };

    swLaps.push(lapObj);
    swLastLapElapsed = swTotalElapsed;

    // Render table row
    renderLapRow(lapObj);
    
    // Recalculate stats (Min/Max lap times)
    calculateLapStats();
    
    // Sound confirmation
    playBeep(750, 0.08);
  }

  function renderLapRow(lap) {
    // Remove empty placeholder row if present
    const placeholder = lapsList.querySelector('.empty-row-placeholder');
    if (placeholder) placeholder.remove();

    const row = document.createElement('tr');
    row.id = `sw-lap-row-${lap.id}`;
    row.innerHTML = `
      <td>LAP ${lap.id}</td>
      <td class="lap-time-val">${formatTimeMsPlain(lap.lapTime)}</td>
      <td>${formatTimeMsPlain(lap.splitTime)}</td>
    `;
    
    // Insert new lap at the very top of the list for quick visibility
    lapsList.insertBefore(row, lapsList.firstChild);
  }

  function calculateLapStats() {
    if (swLaps.length < 2) {
      swLapStats.classList.add('hidden');
      return;
    }

    // Find min and max lap times
    let minIdx = 0;
    let maxIdx = 0;
    for (let i = 1; i < swLaps.length; i++) {
      if (swLaps[i].lapTime < swLaps[minIdx].lapTime) minIdx = i;
      if (swLaps[i].lapTime > swLaps[maxIdx].lapTime) maxIdx = i;
    }

    // Update Stats Display
    swFastestLapNum.textContent = swLaps[minIdx].id;
    swFastestLapVal.textContent = formatTimeMsPlain(swLaps[minIdx].lapTime);
    swSlowestLapNum.textContent = swLaps[maxIdx].id;
    swSlowestLapVal.textContent = formatTimeMsPlain(swLaps[maxIdx].lapTime);

    swLapStats.classList.remove('hidden');

    // Highlight row cells by adding CSS classes
    swLaps.forEach((lap) => {
      const row = document.getElementById(`sw-lap-row-${lap.id}`);
      if (!row) return;
      
      const lapTimeCell = row.querySelector('.lap-time-val');
      lapTimeCell.classList.remove('lap-fastest', 'lap-slowest');

      if (lap.id === swLaps[minIdx].id) {
        lapTimeCell.classList.add('lap-fastest');
      } else if (lap.id === swLaps[maxIdx].id) {
        lapTimeCell.classList.add('lap-slowest');
      }
    });
  }

  function resetStopwatch() {
    swRunning = false;
    cancelAnimationFrame(swAnimationId);
    
    // Reset timers
    swStartTime = 0;
    swAccumulatedTime = 0;
    swLastLapElapsed = 0;
    swLaps = [];

    // Reset displays
    swTimeDisplay.innerHTML = `00:00<span class="ms-part">.00</span>`;
    swLapCurrentDisplay.textContent = `LAP 1 — 00:00.00`;
    stopwatchProgressRing.style.strokeDashoffset = strokeCircumference;

    // Reset controls
    swBtnStart.classList.remove('btn-secondary');
    swBtnStart.classList.add('btn-primary');
    swBtnStart.querySelector('.icon-play').classList.remove('hidden');
    swBtnStart.querySelector('.icon-pause').classList.add('hidden');
    swBtnStart.querySelector('.btn-text').textContent = 'START';

    swBtnLap.setAttribute('disabled', 'true');
    swBtnReset.setAttribute('disabled', 'true');
    swBtnClearLaps.setAttribute('disabled', 'true');

    // Clear Laps Table
    lapsList.innerHTML = `
      <tr class="empty-row-placeholder">
        <td colspan="3">No laps recorded yet. Press START, then LAP.</td>
      </tr>
    `;
    swLapStats.classList.add('hidden');
    
    playBeep(400, 0.15);
  }

  function clearLapsOnly() {
    swLaps = [];
    swLastLapElapsed = swRunning ? (performance.now() - swStartTime + swAccumulatedTime) : 0;
    
    // Clear list
    lapsList.innerHTML = `
      <tr class="empty-row-placeholder">
        <td colspan="3">No laps recorded yet. Press START, then LAP.</td>
      </tr>
    `;
    swLapStats.classList.add('hidden');
    
    if (swRunning) {
      const now = performance.now();
      const swTotalElapsed = now - swStartTime + swAccumulatedTime;
      swLapCurrentDisplay.textContent = `LAP 1 — ${formatTimeMsPlain(swTotalElapsed - swLastLapElapsed)}`;
    } else {
      swLapCurrentDisplay.textContent = `LAP 1 — 00:00.00`;
    }
    
    playBeep(400, 0.1);
  }

  swBtnStart.addEventListener('click', toggleStopwatch);
  swBtnLap.addEventListener('click', recordLap);
  swBtnReset.addEventListener('click', resetStopwatch);
  swBtnClearLaps.addEventListener('click', clearLapsOnly);


  /* ==========================================
   * 4. INTERVAL TRAINING TIMER STATE MACHINE
   * ========================================== */
  let intRunning = false;
  let intTimerId = null;
  let workoutSchedule = []; // Array of phase steps { name, duration, round }
  let currentStepIndex = 0;
  let stepSecondsRemaining = 0;
  
  // Custom presets
  const presets = {
    tabata: { warmup: 10, work: 20, rest: 10, rounds: 8, cooldown: 15 },
    boxing: { warmup: 10, work: 180, rest: 60, rounds: 3, cooldown: 30 },
    hiit: { warmup: 15, work: 40, rest: 20, rounds: 10, cooldown: 30 }
  };

  // Form Controls
  const presetSelect = document.getElementById('preset-select');
  const sliderWarmup = document.getElementById('cfg-warmup');
  const sliderWork = document.getElementById('cfg-work');
  const sliderRest = document.getElementById('cfg-rest');
  const sliderRounds = document.getElementById('cfg-rounds');
  const sliderCooldown = document.getElementById('cfg-cooldown');
  
  const valWarmup = document.getElementById('val-warmup');
  const valWork = document.getElementById('val-work');
  const valRest = document.getElementById('val-rest');
  const valRounds = document.getElementById('val-rounds');
  const valCooldown = document.getElementById('val-cooldown');
  
  const intBtnApply = document.getElementById('int-btn-apply');

  // Screen Displays
  const intScreen = document.getElementById('interval-workout-screen');
  const intColorRing = document.getElementById('interval-color-ring');
  const intProgressIndicator = document.getElementById('interval-progress');
  const intRoundCount = document.getElementById('int-round-count');
  const intTotalRemaining = document.getElementById('int-total-remaining');
  const intPhaseName = document.getElementById('int-phase-name');
  const intTimeReadout = document.getElementById('int-time');
  const intNextPhase = document.getElementById('int-next-phase');

  // Control Buttons
  const intBtnStart = document.getElementById('int-btn-start');
  const intBtnReset = document.getElementById('int-btn-reset');
  const intBtnPrev = document.getElementById('int-btn-prev');
  const intBtnNext = document.getElementById('int-btn-next');

  // Synchronize input sliders with displayed value bubbles
  function syncSliderValues() {
    valWarmup.textContent = `${sliderWarmup.value}s`;
    valWork.textContent = formatSliderSeconds(sliderWork.value);
    valRest.textContent = `${sliderRest.value}s`;
    valRounds.textContent = sliderRounds.value;
    valCooldown.textContent = `${sliderCooldown.value}s`;
  }

  function formatSliderSeconds(seconds) {
    if (seconds < 60) return `${seconds}s`;
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return s === 0 ? `${m}m` : `${m}m ${s}s`;
  }

  // Load custom values or defaults from local storage
  function loadStoredSettings() {
    const stored = localStorage.getItem('aero_timer_config');
    if (stored) {
      try {
        const config = JSON.parse(stored);
        sliderWarmup.value = config.warmup ?? 10;
        sliderWork.value = config.work ?? 40;
        sliderRest.value = config.rest ?? 20;
        sliderRounds.value = config.rounds ?? 10;
        sliderCooldown.value = config.cooldown ?? 15;
        
        // Find if matches preset
        presetSelect.value = config.preset || 'custom';
        syncSliderValues();
      } catch (e) {
        console.warn('Failed to parse cached settings, using fallback presets');
      }
    } else {
      // Default initial sync
      syncSliderValues();
    }
  }

  function saveStoredSettings(presetName = 'custom') {
    const config = {
      preset: presetName,
      warmup: parseInt(sliderWarmup.value),
      work: parseInt(sliderWork.value),
      rest: parseInt(sliderRest.value),
      rounds: parseInt(sliderRounds.value),
      cooldown: parseInt(sliderCooldown.value)
    };
    localStorage.setItem('aero_timer_config', JSON.stringify(config));
  }

  // Apply Presets to Form Values
  presetSelect.addEventListener('change', () => {
    const preset = presetSelect.value;
    if (preset !== 'custom' && presets[preset]) {
      const p = presets[preset];
      sliderWarmup.value = p.warmup;
      sliderWork.value = p.work;
      sliderRest.value = p.rest;
      sliderRounds.value = p.rounds;
      sliderCooldown.value = p.cooldown;
      
      syncSliderValues();
      saveStoredSettings(preset);
      // Trigger workout schedule build & reload immediately
      applyWorkoutConfiguration();
    }
  });

  // Track slider modifications and flag as custom
  [sliderWarmup, sliderWork, sliderRest, sliderRounds, sliderCooldown].forEach((slider) => {
    slider.addEventListener('input', () => {
      syncSliderValues();
      presetSelect.value = 'custom';
      saveStoredSettings('custom');
    });
  });

  // Build sequential workout list
  function buildWorkoutSchedule() {
    const warmup = parseInt(sliderWarmup.value);
    const work = parseInt(sliderWork.value);
    const rest = parseInt(sliderRest.value);
    const rounds = parseInt(sliderRounds.value);
    const cooldown = parseInt(sliderCooldown.value);

    const schedule = [];
    
    // 1. Prepare phase
    if (warmup > 0) {
      schedule.push({ name: 'PREPARE', duration: warmup, round: 0 });
    }
    
    // 2. Work & Rest cycles
    for (let r = 1; r <= rounds; r++) {
      schedule.push({ name: 'WORK', duration: work, round: r });
      
      // Rest after work, except for final round
      if (r < rounds && rest > 0) {
        schedule.push({ name: 'REST', duration: rest, round: r });
      }
    }
    
    // 3. Cooldown phase
    if (cooldown > 0) {
      schedule.push({ name: 'COOLDOWN', duration: cooldown, round: rounds });
    }

    return schedule;
  }

  // Calculate total duration remaining starting from a specific step
  function calculateTotalSecondsRemaining(schedule, currentIdx, currentStepSecondsLeft) {
    let total = currentStepSecondsLeft;
    for (let i = currentIdx + 1; i < schedule.length; i++) {
      total += schedule[i].duration;
    }
    return total;
  }

  // Format seconds to simple MM:SS
  function formatSeconds(sec) {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  // Set color theme depending on current workout phase
  function updatePhaseTheme(phaseName) {
    intColorRing.classList.remove('prepare', 'work', 'rest', 'cooldown');
    
    switch (phaseName.toUpperCase()) {
      case 'PREPARE':
        intColorRing.classList.add('prepare');
        break;
      case 'WORK':
        intColorRing.classList.add('work');
        break;
      case 'REST':
        intColorRing.classList.add('rest');
        break;
      case 'COOLDOWN':
        intColorRing.classList.add('cooldown');
        break;
      default:
        intColorRing.classList.add('cooldown');
    }
  }

  // Render the current state on the interval timer dashboard
  function renderIntervalScreen() {
    if (workoutSchedule.length === 0) return;

    if (currentStepIndex >= workoutSchedule.length) {
      // Finished state
      intPhaseName.textContent = 'FINISHED';
      intTimeReadout.textContent = '00:00';
      intNextPhase.textContent = 'Workout Complete!';
      intRoundCount.textContent = `DONE`;
      intTotalRemaining.textContent = '00:00';
      
      intProgressIndicator.style.strokeDashoffset = strokeCircumference;
      intScreen.classList.remove('timer-running');
      return;
    }

    const currentStep = workoutSchedule[currentStepIndex];
    
    // 1. Text displays
    intPhaseName.textContent = currentStep.name;
    intTimeReadout.textContent = formatSeconds(stepSecondsRemaining);
    
    // 2. Status badges
    const totalRounds = parseInt(sliderRounds.value);
    if (currentStep.name === 'PREPARE') {
      intRoundCount.textContent = `PREP`;
    } else if (currentStep.name === 'COOLDOWN') {
      intRoundCount.textContent = `COOL`;
    } else {
      intRoundCount.textContent = `${currentStep.round} / ${totalRounds}`;
    }

    // Total remaining time across the entire workout
    const totalRemaining = calculateTotalSecondsRemaining(workoutSchedule, currentStepIndex, stepSecondsRemaining);
    intTotalRemaining.textContent = formatSeconds(totalRemaining);

    // 3. Next phase preview string
    if (currentStepIndex + 1 < workoutSchedule.length) {
      const nextStep = workoutSchedule[currentStepIndex + 1];
      let nextLabel = nextStep.name;
      if (nextStep.name === 'WORK' || nextStep.name === 'REST') {
        nextLabel = `${nextStep.name} (R${nextStep.round})`;
      }
      intNextPhase.textContent = `Next: ${nextLabel} (${formatSeconds(nextStep.duration)})`;
    } else {
      intNextPhase.textContent = 'Next: Finish';
    }

    // 4. Progress circle animation (draining circle)
    const progressPercent = stepSecondsRemaining / currentStep.duration;
    intProgressIndicator.style.strokeDashoffset = strokeCircumference - (progressPercent * strokeCircumference);

    // 5. Dynamic colors
    updatePhaseTheme(currentStep.name);
  }

  // Core ticker executing every second
  function tickIntervalTimer() {
    if (currentStepIndex >= workoutSchedule.length) {
      finishWorkout();
      return;
    }

    // Sound alerts triggers
    if (stepSecondsRemaining <= 4 && stepSecondsRemaining > 1) {
      // Tick down warnings (3, 2, 1) - play 600Hz high short beep
      playBeep(600, 0.1);
    } else if (stepSecondsRemaining === 1) {
      // Transition warning - play whistle or transition beep in next tick. 
      // Handled at the end of the tick.
    }

    stepSecondsRemaining--;

    if (stepSecondsRemaining < 0) {
      // Switch phase
      currentStepIndex++;
      if (currentStepIndex < workoutSchedule.length) {
        // Load next phase
        const nextStep = workoutSchedule[currentStepIndex];
        stepSecondsRemaining = nextStep.duration;
        
        // Play alert & voice announce phase transition
        playWhistle();
        announcePhase(nextStep.name, nextStep.round);
      } else {
        // Complete
        finishWorkout();
        return;
      }
    }

    renderIntervalScreen();
  }

  function announcePhase(phaseName, roundNumber) {
    if (phaseName === 'WORK') {
      speakText(`Round ${roundNumber}. Work!`);
    } else if (phaseName === 'REST') {
      speakText('Rest.');
    } else if (phaseName === 'COOLDOWN') {
      speakText('Cooldown.');
    }
  }

  function startIntervalTimer() {
    initAudioContext();
    if (workoutSchedule.length === 0) {
      applyWorkoutConfiguration();
    }

    if (!intRunning) {
      intRunning = true;
      intScreen.classList.add('timer-running');
      
      // Update UI button states
      intBtnStart.classList.add('btn-secondary');
      intBtnStart.classList.remove('btn-primary');
      intBtnStart.querySelector('.icon-play').classList.add('hidden');
      intBtnStart.querySelector('.icon-pause').classList.remove('hidden');
      intBtnStart.querySelector('.btn-text').textContent = 'PAUSE';

      // If just starting, announce first phase
      if (currentStepIndex === 0 && stepSecondsRemaining === workoutSchedule[0].duration) {
        playWhistle();
        const currentStep = workoutSchedule[currentStepIndex];
        announcePhase(currentStep.name, currentStep.round || 1);
      } else {
        playBeep(600, 0.1);
      }

      intTimerId = setInterval(tickIntervalTimer, 1000);
      renderIntervalScreen();
    } else {
      pauseIntervalTimer();
    }
  }

  function pauseIntervalTimer() {
    intRunning = false;
    intScreen.classList.remove('timer-running');
    clearInterval(intTimerId);
    
    // Update UI button states
    intBtnStart.classList.remove('btn-secondary');
    intBtnStart.classList.add('btn-primary');
    intBtnStart.querySelector('.icon-play').classList.remove('hidden');
    intBtnStart.querySelector('.icon-pause').classList.add('hidden');
    intBtnStart.querySelector('.btn-text').textContent = 'RESUME';

    playBeep(500, 0.1);
  }

  function resetIntervalTimer() {
    pauseIntervalTimer();
    currentStepIndex = 0;
    
    if (workoutSchedule.length > 0) {
      stepSecondsRemaining = workoutSchedule[0].duration;
    }
    
    intBtnStart.querySelector('.btn-text').textContent = 'START';
    renderIntervalScreen();
    playBeep(400, 0.15);
  }

  function stepPreviousPhase() {
    initAudioContext();
    if (workoutSchedule.length === 0) return;
    
    // If we've run > 2 seconds into current step, restart current step instead
    const currentStep = workoutSchedule[currentStepIndex];
    if (currentStep.duration - stepSecondsRemaining > 2) {
      stepSecondsRemaining = currentStep.duration;
      playBeep(500, 0.1);
      renderIntervalScreen();
      return;
    }

    if (currentStepIndex > 0) {
      currentStepIndex--;
      stepSecondsRemaining = workoutSchedule[currentStepIndex].duration;
      playBeep(500, 0.1);
      
      if (intRunning) {
        announcePhase(workoutSchedule[currentStepIndex].name, workoutSchedule[currentStepIndex].round);
      }
      renderIntervalScreen();
    }
  }

  function stepNextPhase() {
    initAudioContext();
    if (workoutSchedule.length === 0) return;

    if (currentStepIndex + 1 < workoutSchedule.length) {
      currentStepIndex++;
      stepSecondsRemaining = workoutSchedule[currentStepIndex].duration;
      playBeep(500, 0.1);
      
      if (intRunning) {
        announcePhase(workoutSchedule[currentStepIndex].name, workoutSchedule[currentStepIndex].round);
      }
      renderIntervalScreen();
    } else {
      finishWorkout();
    }
  }

  function finishWorkout() {
    intRunning = false;
    intScreen.classList.remove('timer-running');
    clearInterval(intTimerId);

    // Play final sports horn whistle combination
    playWhistle();
    setTimeout(playWhistle, 300);
    speakText('Workout complete. Excellent work!');

    currentStepIndex = workoutSchedule.length; // sets to index beyond bounds
    
    // UI Button setup
    intBtnStart.classList.remove('btn-secondary');
    intBtnStart.classList.add('btn-primary');
    intBtnStart.querySelector('.icon-play').classList.remove('hidden');
    intBtnStart.querySelector('.icon-pause').classList.add('hidden');
    intBtnStart.querySelector('.btn-text').textContent = 'RESTART';
    
    renderIntervalScreen();
  }

  function applyWorkoutConfiguration() {
    workoutSchedule = buildWorkoutSchedule();
    resetIntervalTimer();
  }

  // Event Listeners
  intBtnStart.addEventListener('click', () => {
    // If completed previously, restart from scratch
    if (currentStepIndex >= workoutSchedule.length) {
      resetIntervalTimer();
    }
    startIntervalTimer();
  });
  intBtnReset.addEventListener('click', resetIntervalTimer);
  intBtnPrev.addEventListener('click', stepPreviousPhase);
  intBtnNext.addEventListener('click', stepNextPhase);
  intBtnApply.addEventListener('click', () => {
    applyWorkoutConfiguration();
    // visual feedback overlay blink
    intBtnApply.style.borderColor = 'var(--color-green)';
    intBtnApply.style.boxShadow = '0 0 10px var(--color-green-glow)';
    setTimeout(() => {
      intBtnApply.style.borderColor = '';
      intBtnApply.style.boxShadow = '';
    }, 400);
  });


  /* ==========================================
   * 5. INITIALIZE
   * ========================================== */
  loadStoredSettings();
  applyWorkoutConfiguration();

});
