// ========== MULTI-LANGUAGE LIVE TRANSCRIPTION WITH ORIGINAL SCRIPT PRESERVATION ==========

// DOM Elements
const startBtn = document.getElementById('startRecordBtn');
const pauseBtn = document.getElementById('pauseRecordBtn');
const stopBtn = document.getElementById('stopRecordBtn');
const visualizer = document.getElementById('visualizer');
const visualizerBars = document.getElementById('visualizerBars');
const recordingTimeSpan = document.getElementById('recordingTime');
const durationDisplay = document.getElementById('durationDisplay');
const recordingStatus = document.getElementById('recordingStatus');
const langCountSpan = document.getElementById('langCount');
const sessionCountSpan = document.getElementById('sessionCount');
const wordCountSpan = document.getElementById('wordCount');
const segmentCountSpan = document.getElementById('segmentCount');
const connectionBadge = document.getElementById('connectionBadge');
const connectionBadgeText = document.getElementById('connectionBadgeText');
const micOrb = document.getElementById('micOrb');
const micHint = document.getElementById('micHint');
const statusStatCard = document.getElementById('statusStatCard');
const transcriptFeed = document.getElementById('transcriptFeed');
const langTagsDiv = document.getElementById('langTags');

function emptyTranscriptHtml() {
    return `
        <div class="transcript-placeholder">
            <i class="fas fa-comments"></i>
            <p>Your words appear here as you speak. Grey text is still being worked out.</p>
        </div>
    `;
}
const languageSummary = document.getElementById('languageSummary');
const languagesDetectedDiv = document.getElementById('languagesDetected');
const transcriptTextDiv = document.getElementById('transcriptText');
const historyList = document.getElementById('historyList');
const translationLang = document.getElementById('translationLang');
const translationResult = document.getElementById('translationResult');

// Recording state
let mediaRecorder = null;
let audioChunks = [];
let micStream = null;
let liveStreamSocket = null;
let audioContext = null;
let pcmProcessor = null;
let pcmSource = null;
let interimTranscript = '';
let streamingSampleRate = 16000;
let isRecording = false;
let isPaused = false;
let startTime = null;
let timerInterval = null;
let currentTranscript = [];
let currentLiveSessionId = null;
let detectedLanguagesSet = new Set();
let recordings = JSON.parse(localStorage.getItem('liveRecordings')) || [];
let audioAnalyser = null;
let visualizerAnimationId = null;
let activeHistoryId = null;

function setConnectionStatus(state, label) {
    const states = ['idle', 'connecting', 'live', 'paused', 'error'];
    connectionBadge.className = 'status-pill ' + (states.includes(state) ? state : 'idle');
    connectionBadgeText.textContent = label;
    statusStatCard.className = 'stat-card' + (state === 'live' ? ' status-live' : state === 'paused' ? ' status-paused' : state === 'error' ? ' status-error' : '');
    recordingStatus.textContent = label;
    micOrb.className = 'mic-orb' + (state === 'live' ? ' active' : state === 'paused' ? ' paused' : '');
}

function updateCounts() {
    const words = getVisibleText().split(/\s+/).filter(Boolean).length;
    wordCountSpan.textContent = words;
    segmentCountSpan.textContent = currentTranscript.length;
}

// Language scripts and display names
const languageScripts = {
    'hi': { script: 'Devanagari', font: 'Noto Sans Devanagari', name: 'Hindi' },
    'mr': { script: 'Devanagari', font: 'Noto Sans Devanagari', name: 'Marathi' },
    'bn': { script: 'Bengali', font: 'Noto Sans Bengali', name: 'Bengali' },
    'ta': { script: 'Tamil', font: 'Noto Sans Tamil', name: 'Tamil' },
    'te': { script: 'Telugu', font: 'Noto Sans Telugu', name: 'Telugu' },
    'gu': { script: 'Gujarati', font: 'Noto Sans Gujarati', name: 'Gujarati' },
    'kn': { script: 'Kannada', font: 'Noto Sans Kannada', name: 'Kannada' },
    'ml': { script: 'Malayalam', font: 'Noto Sans Malayalam', name: 'Malayalam' },
    'pa': { script: 'Gurmukhi', font: 'Noto Sans Gurmukhi', name: 'Punjabi' },
    'en': { script: 'Latin', font: 'Segoe UI', name: 'English' }
};

function buildStreamWebSocketUrl(sessionId) {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${protocol}//${window.location.host}/api/live/stream?session_id=${encodeURIComponent(sessionId)}`;
}

function stopPcmCapture() {
    if (pcmProcessor) {
        try {
            pcmProcessor.disconnect();
        } catch (e) { /* ignore */ }
        pcmProcessor.onaudioprocess = null;
        pcmProcessor = null;
    }
    if (pcmSource) {
        try {
            pcmSource.disconnect();
        } catch (e) { /* ignore */ }
        pcmSource = null;
    }
    if (audioContext) {
        audioContext.close().catch(() => {});
        audioContext = null;
    }
}

function startPcmCapture(stream) {
    stopPcmCapture();
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    audioContext = new AudioCtx({ sampleRate: streamingSampleRate });
    pcmSource = audioContext.createMediaStreamSource(stream);
    const bufferSize = 4096;
    pcmProcessor = audioContext.createScriptProcessor(bufferSize, 1, 1);
    pcmProcessor.onaudioprocess = (event) => {
        if (!isRecording || isPaused || !liveStreamSocket || liveStreamSocket.readyState !== WebSocket.OPEN) {
            return;
        }
        const input = event.inputBuffer.getChannelData(0);
        const pcm = new Int16Array(input.length);
        for (let i = 0; i < input.length; i++) {
            const sample = Math.max(-1, Math.min(1, input[i]));
            pcm[i] = sample < 0 ? sample * 0x8000 : sample * 0x7FFF;
        }
        liveStreamSocket.send(pcm.buffer);
    };
    pcmSource.connect(pcmProcessor);
    pcmProcessor.connect(audioContext.destination);
}

function disconnectLiveStream(sendStop = true) {
    if (liveStreamSocket) {
        try {
            if (sendStop && liveStreamSocket.readyState === WebSocket.OPEN) {
                liveStreamSocket.send(JSON.stringify({ type: 'stop' }));
            }
            liveStreamSocket.close();
        } catch (e) { /* ignore */ }
        liveStreamSocket = null;
    }
}

/** Tell the server to stop, and wait until it has sent the last words. */
let finishing = Promise.resolve();
function finishLiveStream() {
    const socket = liveStreamSocket;
    liveStreamSocket = null;
    // Stop may be pressed while Pause is still waiting: share that wait
    if (!socket || socket.readyState !== WebSocket.OPEN) return finishing;
    finishing = new Promise((resolve) => {
        const done = () => {
            clearTimeout(timer);
            resolve();
        };
        const timer = setTimeout(() => {
            socket.close();
            done();
        }, 15000);
        socket.addEventListener('close', done);
        socket.send(JSON.stringify({ type: 'stop' }));
    });
    return finishing;
}

function connectLiveStream(sessionId) {
    setConnectionStatus('connecting', 'Connecting…');
    return new Promise((resolve, reject) => {
        disconnectLiveStream(false);
        const ws = new WebSocket(buildStreamWebSocketUrl(sessionId));
        ws.binaryType = 'arraybuffer';
        let settled = false;

        ws.onopen = () => {
            liveStreamSocket = ws;
        };

        ws.onmessage = (event) => {
            let data;
            try {
                data = JSON.parse(event.data);
            } catch (e) {
                return;
            }

            if (data.type === 'connected' && !settled) {
                settled = true;
                setConnectionStatus('live', 'Live');
                micHint.textContent = 'Listening… speak naturally in any supported language.';
                resolve(ws);
                return;
            }

            if (data.type === 'error') {
                if (!settled) {
                    settled = true;
                    reject(new Error(data.message || 'Streaming error'));
                } else {
                    showNotification(data.message || 'Streaming error', 'error');
                }
                return;
            }

            if (data.type === 'partial') {
                interimTranscript = data.text || '';
                updateTranscriptDisplay();
                return;
            }

            if (data.type === 'final') {
                interimTranscript = '';
                const text = (data.text || '').trim();
                if (!text) {
                    updateTranscriptDisplay();
                    return;
                }
                const detectedLang = detectLanguageFromText(text);
                detectedLanguagesSet.add(detectedLang);
                updateDetectedLanguages();
                const segment = data.segment || {
                    text,
                    language: detectedLang,
                    timestamp: new Date().toISOString(),
                    confidence: data.confidence || 0
                };
                currentTranscript.push(segment);
                updateTranscriptDisplay();
            }
        };

        ws.onerror = () => {
            if (!settled) {
                settled = true;
                reject(new Error('WebSocket connection failed'));
            }
        };

        ws.onclose = () => {
            if (!settled) {
                settled = true;
                reject(new Error('Streaming connection closed before ready'));
            }
        };

        setTimeout(() => {
            if (!settled) {
                settled = true;
                reject(new Error('Timed out connecting to AssemblyAI streaming'));
            }
        }, 15000);
    });
}

// Language detection from transcript text (for UI labels)
function detectLanguageFromText(text) {
    const patterns = {
        'hi': /[\u0900-\u097F]|(?:है|का|की|में|को|से|पर|ने|वाले|करना|जाना|आना|यह|वह|मैं|तू|तुम|आप|हम|ये|वे)/i,
        'mr': /[\u0900-\u097F]|(?:आहे|का|चा|ची|मध्ये|साठी|करून|जातो|होत|पाहिजे|मी|तू|तुम्ही|आम्ही)/i,
        'bn': /[\u0980-\u09FF]|(?:এটি|আছে|করা|যাওয়া|হয়|আমি|তুমি|আপনি|আমরা|তারা)/i,
        'ta': /[\u0B80-\u0BFF]|(?:என்று|இது|அது|உள்ளது|செய்ய|நான்|நீ|அவர்|நாம்|நீங்கள்)/i,
        'te': /[\u0C00-\u0C7F]|(?:అని|ఈ|ఆ|చేయడం|ఉంది|నేను|నువ్వు|ఆయన|మేము)/i,
        'gu': /[\u0A80-\u0AFF]|(?:છે|કરે|માટે|થી|ઉપર|હું|તું|તમે|અમે)/i,
        'kn': /[\u0C80-\u0CFF]|(?:ಎಂದು|ಇದು|ಅದು|ಮಾಡಲು|ಇದೆ|ನಾನು|ನೀವು|ಅವರು|ನಾವು)/i,
        'ml': /[\u0D00-\u0D7F]|(?:എന്ന്|ഇത്|അത്|ചെയ്യാൻ|ഉണ്ട്|ഞാൻ|നിങ്ങൾ|അവർ|നാം)/i,
        'pa': /[\u0A00-\u0A7F]|(?:ਹੈ|ਕਰਦਾ|ਲਈ|ਤੋਂ|ਉੱਤੇ|ਮੈਂ|ਤੂੰ|ਤੁਸੀਂ|ਅਸੀਂ)/i,
        'en': /[a-zA-Z]{3,}/
    };

    for (const [lang, pattern] of Object.entries(patterns)) {
        if (pattern.test(text)) {
            return lang;
        }
    }
    return 'en'; // Default to English
}

function updateDetectedLanguages() {
    langCountSpan.textContent = detectedLanguagesSet.size;
    if (detectedLanguagesSet.size > 0) {
        languagesDetectedDiv.style.display = 'block';
        const langNames = Array.from(detectedLanguagesSet).map(lang => 
            languageScripts[lang]?.name || lang.toUpperCase()
        );
        languageSummary.textContent = `${detectedLanguagesSet.size} language${detectedLanguagesSet.size === 1 ? '' : 's'} detected`;
        langTagsDiv.innerHTML = langNames.map(name => 
            `<span class="lang-tag">${name}</span>`
        ).join('');
    } else {
        languagesDetectedDiv.style.display = 'none';
        languageSummary.textContent = '0 detected';
        langTagsDiv.innerHTML = '';
    }
}

function updateTranscriptDisplay() {
    updateCounts();

    if (currentTranscript.length === 0 && !interimTranscript) {
        transcriptTextDiv.classList.add('empty');
        transcriptFeed.innerHTML = emptyTranscriptHtml();
        return;
    }

    transcriptTextDiv.classList.remove('empty');
    let html = '';
    for (const segment of currentTranscript) {
        const langInfo = languageScripts[segment.language] || languageScripts['en'];
        const label = languageScripts[segment.language]?.name || segment.language?.toUpperCase() || 'Detected';
        const ts = segment.timestamp ? new Date(segment.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '';
        html += `
            <div class="segment-card">
                <div class="segment-meta">
                    <span class="segment-lang">${escapeHtml(label)}</span>
                    <span>${ts}</span>
                </div>
                <div class="segment-body" style="font-family: '${langInfo.font}', 'Segoe UI', sans-serif;">${escapeHtml(segment.text)}</div>
            </div>
        `;
    }
    if (interimTranscript) {
        html += `
            <div class="interim-card">
                <div class="interim-label"><span class="pulse-dot"></span> Listening</div>
                <div class="interim-text">${escapeHtml(interimTranscript)}</div>
            </div>
        `;
    }
    transcriptFeed.innerHTML = html;
    transcriptTextDiv.scrollTop = transcriptTextDiv.scrollHeight;
}

function getFullTranscriptText() {
    return currentTranscript.map(segment => segment.text).join(' ');
}

/** Finished text plus the words still being worked out. */
function getVisibleText() {
    return `${getFullTranscriptText()} ${interimTranscript}`.trim();
}

function clearTranslation() {
    translationResult.innerHTML = '';
    translationResult.style.display = 'none';
}

function startTimer() {
    if (timerInterval) clearInterval(timerInterval);
    timerInterval = setInterval(() => {
        if (!startTime) return;
        const elapsed = Math.floor((new Date() - startTime) / 1000);
        const minutes = Math.floor(elapsed / 60);
        const seconds = elapsed % 60;
        const timeStr = `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
        recordingTimeSpan.textContent = timeStr;
        durationDisplay.textContent = timeStr;
    }, 1000);
}

function stopTimer() {
    if (timerInterval) {
        clearInterval(timerInterval);
        timerInterval = null;
    }
}

function startVisualizer(stream) {
    visualizer.style.display = 'block';
    visualizer.classList.add('active');
    visualizerBars.innerHTML = '';
    const barCount = 48;
    const bars = [];
    for (let i = 0; i < barCount; i++) {
        const bar = document.createElement('div');
        bar.className = 'vis-bar';
        bar.style.height = '6px';
        visualizerBars.appendChild(bar);
        bars.push(bar);
    }

    if (stream && (window.AudioContext || window.webkitAudioContext)) {
        try {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (!audioContext) audioContext = new AudioCtx();
            if (audioContext.state === 'suspended') audioContext.resume();
            const source = audioContext.createMediaStreamSource(stream);
            audioAnalyser = audioContext.createAnalyser();
            audioAnalyser.fftSize = 64;
            source.connect(audioAnalyser);
            const data = new Uint8Array(audioAnalyser.frequencyBinCount);

            function draw() {
                if (!isRecording || isPaused) return;
                visualizerAnimationId = requestAnimationFrame(draw);
                audioAnalyser.getByteFrequencyData(data);
                bars.forEach((bar, i) => {
                    const idx = Math.floor((i / barCount) * data.length);
                    const h = Math.max(6, (data[idx] / 255) * 72);
                    bar.style.height = `${h}px`;
                });
            }
            draw();
            return;
        } catch (e) {
            console.warn('Analyser visualizer unavailable', e);
        }
    }

    visualizer.animateInterval = setInterval(() => {
        if (!isRecording || isPaused) return;
        bars.forEach(bar => {
            bar.style.height = `${8 + Math.random() * 50}px`;
        });
    }, 80);
}

function stopVisualizer() {
    visualizer.style.display = 'none';
    visualizer.classList.remove('active');
    if (visualizerAnimationId) {
        cancelAnimationFrame(visualizerAnimationId);
        visualizerAnimationId = null;
    }
    if (visualizer.animateInterval) {
        clearInterval(visualizer.animateInterval);
        visualizer.animateInterval = null;
    }
    audioAnalyser = null;
}

// Live recording: mic → PCM WebSocket → AssemblyAI (server proxy)
async function startRecording() {
    // Browsers only offer the microphone on localhost or https addresses
    if (!navigator.mediaDevices?.getUserMedia) {
        const message = 'The microphone is blocked at this address. Open http://localhost:5000 on this computer instead.';
        setConnectionStatus('error', 'Microphone blocked');
        micHint.textContent = message;
        showNotification(message, 'error');
        return;
    }

    try {
        const startResponse = await fetch('/api/live/start', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                session_name: `Recording ${new Date().toLocaleString()}`
            })
        });
        const startData = await startResponse.json();
        if (!startResponse.ok || !startData.success) {
            throw new Error(startData.error || 'Failed to start live session');
        }
        currentLiveSessionId = startData.session_id;
        if (startData.streaming?.sample_rate) {
            streamingSampleRate = startData.streaming.sample_rate;
        }

        micStream = await navigator.mediaDevices.getUserMedia({
            audio: {
                echoCancellation: true,
                noiseSuppression: true,
                channelCount: 1,
            }
        });

        mediaRecorder = new MediaRecorder(micStream);
        audioChunks = [];
        mediaRecorder.ondataavailable = (event) => {
            if (event.data.size > 0) {
                audioChunks.push(event.data);
            }
        };
        mediaRecorder.start(1000);

        interimTranscript = '';
        currentTranscript = [];
        activeHistoryId = null;
        detectedLanguagesSet.clear();
        updateDetectedLanguages();
        updateTranscriptDisplay();
        clearTranslation();

        await connectLiveStream(currentLiveSessionId);
        startPcmCapture(micStream);

        isRecording = true;
        isPaused = false;
        startTime = new Date();
        startTimer();
        startVisualizer(micStream);

        startBtn.disabled = true;
        pauseBtn.disabled = false;
        stopBtn.disabled = false;
        startBtn.classList.add('recording');
        pauseBtn.innerHTML = '<i class="fas fa-pause"></i> Pause';
        pauseBtn.onclick = pauseRecording;

        showNotification('Live transcription connected', 'success');
    } catch (error) {
        console.error('Error starting recording:', error);
        disconnectLiveStream(false);
        stopPcmCapture();
        if (micStream) {
            micStream.getTracks().forEach(track => track.stop());
            micStream = null;
        }
        currentLiveSessionId = null;
        setConnectionStatus('error', 'Error');
        showNotification(error.message || 'Could not start live transcription.', 'error');
    }
}

async function pauseRecording() {
    if (!isRecording || isPaused) return;
    isPaused = true;
    stopPcmCapture();

    if (mediaRecorder && mediaRecorder.state === 'recording') {
        mediaRecorder.pause();
    }
    stopTimer();
    stopVisualizer();

    setConnectionStatus('paused', 'Pausing');
    pauseBtn.disabled = true;
    await finishLiveStream();
    if (!isRecording) return; // Stop was pressed meanwhile
    interimTranscript = '';
    pauseBtn.disabled = false;
    pauseBtn.innerHTML = '<i class="fas fa-play"></i> Resume';
    pauseBtn.onclick = resumeRecording;
    setConnectionStatus('paused', 'Paused');
    micHint.textContent = 'Paused — click Resume to continue transcribing.';
    updateTranscriptDisplay();
    showNotification('Recording paused', 'info');
}

async function resumeRecording() {
    if (!isRecording || !isPaused || !currentLiveSessionId) return;
    try {
        await connectLiveStream(currentLiveSessionId);
        if (micStream) {
            startPcmCapture(micStream);
        }
        isPaused = false;
        if (mediaRecorder && mediaRecorder.state === 'paused') {
            mediaRecorder.resume();
        }
        startTimer();
        startVisualizer(micStream);
        pauseBtn.innerHTML = '<i class="fas fa-pause"></i> Pause';
        pauseBtn.onclick = pauseRecording;
        showNotification('Recording resumed', 'success');
    } catch (error) {
        showNotification(error.message || 'Could not resume streaming', 'error');
    }
}

async function stopRecording() {
    if (!isRecording) return;

    isRecording = false;
    isPaused = false;

    stopPcmCapture();

    if (mediaRecorder && mediaRecorder.state !== 'inactive') {
        mediaRecorder.stop();
    }
    if (micStream) {
        micStream.getTracks().forEach(track => track.stop());
        micStream = null;
    }

    stopTimer();
    stopVisualizer();

    pauseBtn.disabled = true;
    stopBtn.disabled = true;
    setConnectionStatus('connecting', 'Finishing');
    micHint.textContent = 'Getting the last words…';
    await finishLiveStream();
    interimTranscript = '';
    updateTranscriptDisplay();
    startBtn.classList.remove('recording');
    pauseBtn.innerHTML = '<i class="fas fa-pause"></i> Pause';
    pauseBtn.onclick = pauseRecording;
    micHint.textContent = 'Saving…';

    // Save the recording
    if (currentTranscript.length > 0) {
        // Wait for audio data
        await new Promise(resolve => setTimeout(resolve, 500));

        const audioBlob = new Blob(audioChunks, { type: 'audio/webm' });
        await saveRecordingToBackend(audioBlob, currentTranscript, Array.from(detectedLanguagesSet));
    } else {
        currentLiveSessionId = null;
        showNotification('No speech detected in this recording', 'warning');
    }

    startBtn.disabled = false;
    setConnectionStatus('idle', 'Ready');
    micHint.textContent = 'Press Start to record again.';
}

async function saveRecordingToBackend(audioBlob, transcriptSegments, languages) {
    try {
        if (!currentLiveSessionId) {
            throw new Error('Live session not initialized');
        }

        const formData = new FormData();
        formData.append('session_id', currentLiveSessionId);
        if (audioBlob && audioBlob.size > 0) {
            formData.append('audio', audioBlob, `live_${currentLiveSessionId}.webm`);
        }

        const response = await fetch('/api/live/end', {
            method: 'POST',
            body: formData
        });

        const data = await response.json();
        if (data.success) {
            const recording = {
                id: data.db_ids?.live_session_id || data.db_ids?.transcript_id || Date.now(),
                live_session_id: data.db_ids?.live_session_id,
                transcript_id: data.db_ids?.transcript_id,
                audio_url: data.audio_url || null,
                timestamp: new Date().toISOString(),
                transcript: transcriptSegments,
                transcript_text: getFullTranscriptText(),
                languages: languages,
                duration: durationDisplay.textContent,
                title: `Recording ${recordings.length + 1}`
            };
            recordings.unshift(recording);
            localStorage.setItem('liveRecordings', JSON.stringify(recordings.slice(0, 50)));
            updateSessionCount();
            showNotification('Recording saved successfully!', 'success');
        } else {
            throw new Error(data.error);
        }
    } catch (error) {
        console.error('Save error:', error);
        // Fallback to local storage only
        const recording = {
            id: Date.now(),
            timestamp: new Date().toISOString(),
            transcript: transcriptSegments,
            transcript_text: getFullTranscriptText(),
            languages: languages,
            duration: durationDisplay.textContent,
            title: `Recording ${recordings.length + 1}`
        };
        recordings.unshift(recording);
        localStorage.setItem('liveRecordings', JSON.stringify(recordings.slice(0, 50)));
        updateSessionCount();
        showNotification('Recording saved locally (offline mode)', 'warning');
    } finally {
        currentLiveSessionId = null;
    }
}

function updateSessionCount() {
    sessionCountSpan.textContent = `(${recordings.length})`;
    renderHistory();
}

function renderHistory() {
    if (recordings.length === 0) {
        historyList.innerHTML = '<div class="empty-state"><i class="fas fa-microphone"></i><p>No recordings yet. Start recording to see history.</p></div>';
        return;
    }

    historyList.innerHTML = recordings.map(rec => `
        <div class="history-item${activeHistoryId === rec.id ? ' active' : ''}" onclick="loadRecording(${rec.id})">
            <div class="history-title">
                <span>${escapeHtml(rec.title || new Date(rec.timestamp).toLocaleString())}</span>
                <span>${escapeHtml(rec.duration || '00:00')}</span>
            </div>
            <div class="history-preview">${escapeHtml(rec.transcript_text ? rec.transcript_text.substring(0, 100) : 'No text')}...</div>
            <div class="history-meta">
                <span><i class="fas fa-language"></i> ${rec.languages ? rec.languages.map(l => languageScripts[l]?.name || l).join(', ') : 'Auto-detected'}</span>
                <span><i class="fas fa-clock"></i> ${new Date(rec.timestamp).toLocaleTimeString()}</span>
                ${rec.audio_url ? `<span><i class="fas fa-volume-up"></i> <a href="${rec.audio_url}" target="_blank" rel="noopener" onclick="event.stopPropagation()">Play audio</a></span>` : ''}
            </div>
        </div>
    `).join('');
}

function loadRecording(id) {
    const rec = recordings.find(r => r.id === id);
    if (rec) {
        activeHistoryId = id;
        currentTranscript = rec.transcript || [];
        if (typeof currentTranscript === 'string') {
            // Handle old format
            currentTranscript = [{ text: rec.transcript, language: 'en', timestamp: new Date().toISOString() }];
        }
        detectedLanguagesSet = new Set(rec.languages || []);
        updateDetectedLanguages();
        interimTranscript = '';
        updateTranscriptDisplay();
        renderHistory();
        clearTranslation();
        showNotification('Recording loaded', 'success');
    }
}

function clearHistory() {
    if (confirm('Are you sure you want to clear all recording history?')) {
        recordings = [];
        localStorage.setItem('liveRecordings', JSON.stringify(recordings));
        updateSessionCount();
        showNotification('History cleared', 'success');
    }
}

function copyTranscription() {
    const text = getVisibleText();
    if (text) {
        navigator.clipboard.writeText(text);
        showNotification('Copied to clipboard!', 'success');
    } else {
        showNotification('No transcription to copy', 'error');
    }
}

function clearTranscription() {
    if (isRecording) {
        showNotification('Stop recording before clearing the view', 'warning');
        return;
    }
    currentTranscript = [];
    interimTranscript = '';
    detectedLanguagesSet.clear();
    activeHistoryId = null;
    clearTranslation();
    updateTranscriptDisplay();
    updateDetectedLanguages();
    renderHistory();
    showNotification('Transcript view cleared', 'info');
}

async function translateFullTranscript() {
    const fullText = getVisibleText();
    if (!fullText) {
        clearTranslation();
        showNotification('There is no text to translate yet', 'error');
        return;
    }

    const targetLang = translationLang.value;
    translationResult.style.display = 'block';
    translationResult.innerHTML = '<div style="text-align: center;"><i class="fas fa-circle-notch fa-spin"></i> Translating entire transcript...</div>';

    try {
        const response = await fetch('/api/translate-full', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                text: fullText,
                source_lang: 'auto',
                target_lang: targetLang,
                preserve_formatting: true
            })
        });

        const data = await response.json();
        if (data.success) {
            const langName = translationLang.options[translationLang.selectedIndex].text;
            translationResult.innerHTML = `
                <span class="label">${escapeHtml(langName)}</span>
                <div class="translated">${escapeHtml(data.translation)}</div>
            `;
            showNotification('Translation completed!', 'success');
        } else {
            throw new Error(data.error || 'Translation failed');
        }
    } catch (error) {
        translationResult.innerHTML = `<div style="color: var(--bad);"><i class="fas fa-exclamation-triangle"></i> Translation failed: ${escapeHtml(error.message)}</div>`;
    }
}

document.addEventListener('keydown', (e) => {
    if (e.ctrlKey && e.shiftKey && e.key === 'R' && !isRecording) {
        e.preventDefault();
        startRecording();
    }
    if (e.ctrlKey && e.shiftKey && e.key === 'S' && isRecording) {
        e.preventDefault();
        stopRecording();
    }
});

// Load recordings from localStorage
function loadRecordingsFromStorage() {
    const saved = localStorage.getItem('liveRecordings');
    if (saved) {
        recordings = JSON.parse(saved);
        updateSessionCount();
    }
}
async function loadRecordingsFromBackend() {
    try {
const response = await fetch('/api/live/history');
const data = await response.json();

if (data.success && Array.isArray(data.history)) {
    // Expect data.history to be an array of sessions from your DB
    // Adapt fields here to match what your /api/live/history returns
    recordings = data.history.map(s => ({
        id: s.id || s.session_id || Date.now(),
        timestamp: s.created_at || s.timestamp || new Date().toISOString(),
        transcript: s.transcript_segments || s.transcript || [],
        transcript_text: s.transcript_text || '',
        languages: s.languages || [],
        duration: s.duration_display || s.duration || '00:00',
        title: s.title || s.session_name || `Session ${s.id}`
    }));

    updateSessionCount();     // this calls renderHistory()
}
    } catch (err) {
console.error('Failed to load live history:', err);
// fall back to local storage
loadRecordingsFromStorage();
    }
}

// Event listeners
startBtn.onclick = startRecording;
pauseBtn.onclick = pauseRecording;
stopBtn.onclick = stopRecording;

// Initialize
document.addEventListener('DOMContentLoaded', async () => {
    setConnectionStatus('idle', 'Ready');
    updateTranscriptDisplay();
    await loadRecordingsFromBackend();
    loadRecordingsFromStorage();

    // The dashboard links here with ?id=
    const linked = new URLSearchParams(window.location.search).get('id');
    if (linked) loadRecording(Number(linked));
});
