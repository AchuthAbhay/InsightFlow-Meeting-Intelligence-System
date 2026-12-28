// ========== GLOBAL VARIABLES ==========
let selectedFile = null;
let currentTranscript = null;
let currentTranscriptId = null;
let currentHighlights = [];
let currentNotes = [];
let currentTranslation = null;
let currentAudioUrl = null;
let currentPlaybackSpeed = 1;

function syncCurrentTranscriptId(id) {
    if (id === null || id === undefined || Number.isNaN(Number(id))) {
        currentTranscriptId = null;
        window.currentTranscriptId = null;
        localStorage.removeItem('currentTranscriptId');
        return;
    }

    currentTranscriptId = Number(id);
    window.currentTranscriptId = currentTranscriptId;
    localStorage.setItem('currentTranscriptId', String(currentTranscriptId));
}

// ========== AUDIO PLAYBACK ==========
function setPlaybackSpeed(speed) {
    currentPlaybackSpeed = speed;
    const audio = document.getElementById('transcriptAudio');
    if (audio) audio.playbackRate = speed;
    document.querySelectorAll('.speed-btn').forEach(btn => btn.classList.remove('active'));
    event.target.classList.add('active');
}

// ========== EXTERNAL URL PROCESSING ==========
async function processExternalUrl() {
    const url = document.getElementById('externalUrl').value.trim();
    if (!url) {
        showNotification('Please enter a URL', 'error');
        return;
    }

    await processYouTubeUrl(url);
}

function setYouTubeStatus(text, tone = 'muted') {
    const el = document.getElementById('youtubeProcessStatus');
    if (!el) return;
    const colors = {
        muted: 'var(--muted)',
        info: '#d6d3d1',
        success: '#7fd6a4',
        warn: '#f0c068',
    };
    el.style.color = colors[tone] || colors.muted;
    if (!text) {
        el.innerHTML = '';
        return;
    }
    const icons = {
        info: '<i class="fas fa-circle-notch fa-spin" style="margin-right:6px;"></i>',
        success: '<i class="fas fa-bolt" style="margin-right:6px;color:#7fd6a4;"></i>',
        warn: '<i class="fas fa-download" style="margin-right:6px;color:#f0c068;"></i>',
        muted: '',
    };
    el.innerHTML = `${icons[tone] || ''}${escapeHtml(text)}`;
}

async function processYouTubeUrl(url) {
    const processBtn = document.getElementById('youtubeProcessBtn') || document.querySelector('button[onclick="processExternalUrl()"]');
    const languageSelect = document.getElementById('languageSelect');
    const language = document.getElementById('autoDetect').checked ? 'auto' : languageSelect.value;

    try {
        if (processBtn) {
            processBtn.disabled = true;
            processBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Processing...';
        }

        setYouTubeStatus('Getting the transcript. This can take a few minutes for long recordings...', 'info');
        showNotification('Processing link...', 'info');

        const response = await fetch('/api/youtube/process', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                url,
                language
            })
        });

        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(result.error || 'YouTube processing failed');
        }

        currentTranscript = result.transcript;
        syncCurrentTranscriptId(result.db_id || null);
        currentAudioUrl = result.audio_url || null;

        displayTranscript(result.transcript);

        const method = result.processing_method || '';
        if (method === 'youtube_captions' || method === 'youtube_captions_ytdlp') {
            setYouTubeStatus(result.message || 'Loaded from YouTube captions (fast).', 'success');
        } else if (method === 'assemblyai') {
            setYouTubeStatus(result.message || 'Transcribed via AssemblyAI (no speaker diarization).', 'warn');
        } else {
            setYouTubeStatus(result.message || 'Done.', 'success');
        }

        showNotification(result.message || 'YouTube video processed successfully!', 'success');
        loadTranscripts();
    } catch (error) {
        setYouTubeStatus(error.message || 'Failed', 'warn');
        showNotification(error.message || 'Failed to process YouTube URL', 'error');
    } finally {
        if (processBtn) {
            processBtn.disabled = false;
            processBtn.innerHTML = '<i class="fas fa-link"></i> Process';
        }
    }
}

// ========== WORD/SENTENCE HIGHLIGHTING ==========
function showHighlightModal(selectedText, element, isWord = true) {
    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.innerHTML = `
        <div class="modal-container">
            <div class="modal-header">
                <h3><i class="fas fa-highlighter"></i> Highlight Text</h3>
                <button class="modal-close" onclick="this.closest('.modal-overlay').remove()"><i class="fas fa-times"></i></button>
            </div>
            <div class="modal-body">
                <span class="label">Highlight the</span>
                <div class="highlight-type">
                    <button class="type-btn active" data-type="word">Word</button>
                    <button class="type-btn" data-type="sentence">Sentence</button>
                </div>
                <span class="label field">Colour</span>
                <div class="color-options">
                    <div class="color-option color-yellow" data-color="yellow"></div>
                    <div class="color-option color-green" data-color="green"></div>
                    <div class="color-option color-red" data-color="red"></div>
                </div>
                <div class="quote">
                    <small>Text to highlight</small>
                    <p>${escapeHtml(selectedText)}</p>
                </div>
                <div class="modal-buttons">
                    <button class="modal-btn-secondary" onclick="this.closest('.modal-overlay').remove()">Cancel</button>
                    <button class="modal-btn-primary" id="confirmHighlight">Apply Highlight</button>
                </div>
            </div>
        </div>
    `;
    document.body.appendChild(modal);

    let selectedColor = 'yellow';
    let highlightType = 'word';

    document.querySelectorAll('.color-option').forEach(opt => {
        opt.addEventListener('click', () => {
            document.querySelectorAll('.color-option').forEach(o => o.classList.remove('selected'));
            opt.classList.add('selected');
            selectedColor = opt.dataset.color;
        });
    });
    document.querySelector('.color-yellow').classList.add('selected');

    document.querySelectorAll('.type-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.type-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            highlightType = btn.dataset.type;
        });
    });

    document.getElementById('confirmHighlight').onclick = () => {
        applyHighlight(element, selectedText, selectedColor, highlightType);
        modal.remove();
    };
}

function applyHighlight(element, text, color, type) {
    if (type === 'word') {
        element.classList.add(`highlight-${color}`);
        const highlight = {
            id: Date.now(),
            type: 'word',
            text: text,
            color: color,
            timestamp: new Date().toISOString()
        };
        currentHighlights.push(highlight);
        saveHighlightToStorage(highlight);
    } else {
        const sentence = element.closest('.sentence');
        if (sentence) {
            sentence.classList.add(`highlight-${color}`);
            const highlight = {
                id: Date.now(),
                type: 'sentence',
                text: text,
                color: color,
                timestamp: new Date().toISOString()
            };
            currentHighlights.push(highlight);
            saveHighlightToStorage(highlight);
        }
    }
    showNotification('Text highlighted!', 'success');
}

// ========== NOTE MODAL ==========
function showNoteModal(selectedText, element) {
    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.innerHTML = `
        <div class="modal-container">
            <div class="modal-header">
                <h3><i class="fas fa-sticky-note"></i> Add Note</h3>
                <button class="modal-close" onclick="this.closest('.modal-overlay').remove()"><i class="fas fa-times"></i></button>
            </div>
            <div class="modal-body">
                <div class="quote">
                    <small>Reference text</small>
                    <p>${escapeHtml(selectedText)}</p>
                </div>
                <textarea class="modal-textarea" id="noteContent" placeholder="Write your note here..." rows="4"></textarea>
                <div class="modal-buttons">
                    <button class="modal-btn-secondary" onclick="this.closest('.modal-overlay').remove()">Cancel</button>
                    <button class="modal-btn-primary" id="confirmNote">Add Note</button>
                </div>
            </div>
        </div>
    `;
    document.body.appendChild(modal);

    document.getElementById('confirmNote').onclick = () => {
        const noteText = document.getElementById('noteContent').value.trim();
        if (noteText) {
            const note = {
                id: Date.now(),
                text: selectedText,
                note: noteText,
                timestamp: new Date().toISOString()
            };
            currentNotes.push(note);
            saveNoteToStorage(note);
            showNotification('Note added!', 'success');
            modal.remove();
        } else {
            showNotification('Please enter a note', 'error');
        }
    };
}

const DISPLAY_LANGUAGE_NAMES = {
    en: 'English', hi: 'Hindi', mr: 'Marathi', ta: 'Tamil', te: 'Telugu',
    bn: 'Bengali', gu: 'Gujarati', kn: 'Kannada', ml: 'Malayalam', pa: 'Punjabi',
    es: 'Spanish', fr: 'French', de: 'German', ja: 'Japanese', zh: 'Chinese',
};

function detectLanguageFromText(text) {
    if (!text || !text.trim()) return 'en';
    const sample = text.trim().slice(0, 8000);
    if (/[\u0900-\u097F]/.test(sample)) {
        if (/(?:है|का|में|को|मैं|आप|हम)/i.test(sample)) return 'hi';
        if (/(?:आहे|मी|तुम्ही)/i.test(sample)) return 'mr';
    }
    if (/[\u0980-\u09FF]/.test(sample)) return 'bn';
    if (/[\u0B80-\u0BFF]/.test(sample)) return 'ta';
    if (/[\u0C00-\u0C7F]/.test(sample)) return 'te';
    if (/[\u0A80-\u0AFF]/.test(sample)) return 'gu';
    if (/[\u0C80-\u0CFF]/.test(sample)) return 'kn';
    if (/[\u0D00-\u0D7F]/.test(sample)) return 'ml';
    if (/[\u0A00-\u0A7F]/.test(sample)) return 'pa';
    if (/[a-zA-Z]{3,}/.test(sample)) return 'en';
    return 'en';
}

function computeTranscriptMetrics(transcript, languageNameOverride = null) {
    const meta = transcript.metadata || {};
    const segments = transcript.segments || [];
    const fullText = segments.map(s => (s.text || '')).join(' ').trim();

    let totalWordCount = meta.total_words;
    if (!totalWordCount && fullText) {
        totalWordCount = fullText.split(/\s+/).filter(Boolean).length;
    }

    const speakerSet = new Set(segments.map(s => s.speaker).filter(Boolean));
    const speakerCount = meta.speaker_count || speakerSet.size || (segments.length ? 1 : 0);

    let durationSec = 0;
    if (meta.duration != null && Number(meta.duration) > 0) {
        durationSec = Number(meta.duration);
    } else if (segments.length) {
        const maxEnd = Math.max(...segments.map(s => Number(s.end) || 0));
        durationSec = maxEnd > 1000 ? maxEnd / 1000 : maxEnd;
    }

    let languageName = languageNameOverride;
    if (!languageName) {
        const codeFromText = detectLanguageFromText(fullText);
        const code = codeFromText || String(meta.language || 'en').split('-')[0];
        languageName = DISPLAY_LANGUAGE_NAMES[code] || meta.language_name || 'Unknown';
    }

    let confidenceLabel = '—';
    // Captions come without a measured confidence
    if (meta.source !== 'youtube_captions' && meta.confidence != null && meta.confidence !== '') {
        const raw = Number(meta.confidence);
        if (!Number.isNaN(raw)) {
            const pct = raw <= 1 ? Math.round(raw * 100) : Math.round(raw);
            confidenceLabel = `${Math.min(100, Math.max(0, pct))}%`;
        }
    }

    return {
        totalWordCount: totalWordCount || 0,
        speakerCount,
        durationSec,
        languageName,
        confidenceLabel,
        speakers: speakerSet,
    };
}

function applyTranscriptMetrics(metrics) {
    const durationStr = formatDuration(metrics.durationSec);
    document.getElementById('totalSpeakers').textContent = metrics.speakerCount;
    document.getElementById('totalWords').textContent = metrics.totalWordCount;
    document.getElementById('durationDisplay').textContent = durationStr;
    document.getElementById('detectedLanguage').textContent = metrics.languageName;
    document.getElementById('languageConfidence').textContent = metrics.confidenceLabel;
}

// ========== DISPLAY TRANSCRIPT WITH WORD-LEVEL HIGHLIGHTING ==========
function displayTranscript(transcript, languageName = null) {
    if (!transcript || !transcript.segments) return;

    const metrics = computeTranscriptMetrics(transcript, languageName);
    const transcriptContent = document.getElementById('transcriptContent');
    let html = '';

    transcript.segments.forEach((segment, index) => {
        metrics.speakers.add(segment.speaker);
        const words = segment.text.split(' ');

        const sentences = segment.text.match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [segment.text];

        html += `
            <div class="speaker-block" id="segment-${index}">
                <div class="speaker-header">
                    <i class="fas fa-user-circle"></i>
                    <span>${escapeHtml(speakerName(segment.speaker))}</span>
                    <button class="icon-btn" onclick="renameSpeaker(${escapeHtml(JSON.stringify(segment.speaker))})" title="Rename this speaker"><i class="fas fa-pen"></i></button>
                </div>
                <div class="speaker-text" id="text-${index}">
        `;

        sentences.forEach((sentence, sentIdx) => {
            const sentenceWords = sentence.trim().split(' ');
            html += `<span class="sentence" data-sentence="${sentIdx}" onclick="showHighlightModal(${escapeHtml(JSON.stringify(sentence.trim()))}, this, false)" ondblclick="showNoteModal(${escapeHtml(JSON.stringify(sentence.trim()))}, this)">`;
            sentenceWords.forEach((word, wordIdx) => {
                html += `<span class="word" data-word="${wordIdx}" onclick="event.stopPropagation(); showHighlightModal(${escapeHtml(JSON.stringify(word))}, this, true)" ondblclick="event.stopPropagation(); showNoteModal(${escapeHtml(JSON.stringify(word))}, this)">${escapeHtml(word)}</span> `;
            });
            html += `</span> `;
        });

        html += `
                </div>
                <div class="timestamp">${formatTime(segment.start)} - ${formatTime(segment.end)}</div>
                <div class="action-buttons-group">
                    <button class="icon-btn" onclick="showNoteModal(${escapeHtml(JSON.stringify(segment.text))}, this)"><i class="fas fa-sticky-note"></i> Add Note</button>
                    <button class="icon-btn" onclick="translateSegment(${index})"><i class="fas fa-language"></i> Translate Segment</button>
                </div>
            </div>
        `;
    });

    transcriptContent.innerHTML = html;
    applyTranscriptMetrics(metrics);

    document.getElementById('transcriptPlaceholder').style.display = 'none';
    document.getElementById('transcriptDisplay').style.display = 'block';
    document.getElementById('resultsActions').style.display = 'flex';
    document.getElementById('quickModules').style.display = 'flex';
    document.getElementById('languageInfoBar').style.display = 'flex';
    // Transcripts made from captions have no recording to play
    const audio = document.getElementById('transcriptAudio');
    if (!currentAudioUrl) audio.removeAttribute('src');
    else if (audio.getAttribute('src') !== currentAudioUrl) audio.src = currentAudioUrl;
    document.getElementById('audioPlayer').style.display = currentAudioUrl ? 'flex' : 'none';
}

// ========== SHOW ALL TRANSCRIPTS MODAL ==========
async function showAllTranscripts() {
    try {
        const response = await fetch('/api/transcripts');
        const data = await response.json();
        if (!data.success || !data.transcripts) return;

        const modal = document.createElement('div');
        modal.className = 'modal-overlay';
        modal.innerHTML = `
            <div class="modal-container all-transcripts-modal">
                <div class="modal-header">
                    <h3><i class="fas fa-list"></i> All Transcriptions</h3>
                    <button class="modal-close" onclick="this.closest('.modal-overlay').remove()"><i class="fas fa-times"></i></button>
                </div>
                <div class="modal-body">
                    <div class="transcripts-list" id="allTranscriptsList">
                        ${data.transcripts.map(t => `
                            <div class="transcript-item" onclick="loadTranscriptFromDB(${t.id}); this.closest('.modal-overlay').remove();">
                                <div class="recent-icon"><i class="fas fa-file-audio"></i></div>
                                <div class="recent-details">
                                    <div class="recent-title">${escapeHtml(t.title || t.filename)}</div>
                                    <div class="recent-meta">
                                        <span><i class="fas fa-clock"></i> ${formatDuration(t.duration)}</span>
                                        <span><i class="fas fa-user-friends"></i> ${t.speaker_count || 0}</span>
                                        <span><i class="fas fa-calendar"></i> ${new Date(t.created_at).toLocaleDateString()}</span>
                                    </div>
                                </div>
                                <span class="language-badge">${escapeHtml(t.language_name || t.language || 'EN')}</span>
                            </div>
                        `).join('')}
                    </div>
                </div>
            </div>
        `;
        document.body.appendChild(modal);
    } catch (error) {
        showNotification('Failed to load transcripts', 'error');
    }
}

// ========== HELPER FUNCTIONS ==========
function formatDuration(seconds) { if(!seconds) return '00:00'; const mins = Math.floor(seconds / 60); const secs = Math.floor(seconds % 60); return `${mins}:${secs.toString().padStart(2,'0')}`; }
function formatTime(ms) { if(!ms) return '00:00'; const seconds = Math.floor(ms / 1000); const mins = Math.floor(seconds / 60); const secs = seconds % 60; return `${mins.toString().padStart(2,'0')}:${secs.toString().padStart(2,'0')}`; }

// ========== FILE UPLOAD ==========
const uploadContainer = document.getElementById('uploadContainer');
const audioFile = document.getElementById('audioFile');
const browseBtn = document.getElementById('browseBtn');
const fileInfo = document.getElementById('fileInfo');
const transcribeBtn = document.getElementById('transcribeBtn');

browseBtn.addEventListener('click', (e) => { e.stopPropagation(); audioFile.click(); });
uploadContainer.addEventListener('click', () => audioFile.click());
uploadContainer.addEventListener('dragover', (e) => { e.preventDefault(); uploadContainer.classList.add('dragging'); });
uploadContainer.addEventListener('dragleave', () => uploadContainer.classList.remove('dragging'));
uploadContainer.addEventListener('drop', (e) => { e.preventDefault(); if(e.dataTransfer.files.length) handleFileSelection(e.dataTransfer.files[0]); });
audioFile.addEventListener('change', (e) => { if(e.target.files.length) handleFileSelection(e.target.files[0]); });

function handleFileSelection(file) {
    const validTypes = ['audio/mpeg', 'audio/wav', 'audio/mp4', 'audio/x-m4a', 'video/mp4'];
    if (!validTypes.includes(file.type) && !file.name.match(/\.(mp3|wav|m4a|mp4)$/i)) {
        showNotification('Please upload a valid audio/video file', 'error');
        return;
    }
    if (file.size > 100 * 1024 * 1024) { showNotification('File size must be less than 100MB', 'error'); return; }
    selectedFile = file;
    fileInfo.innerHTML = `<i class="fas fa-check-circle" style="color: #7fd6a4;"></i> ${escapeHtml(file.name)} (${(file.size / (1024 * 1024)).toFixed(2)} MB)`;
    transcribeBtn.disabled = false;

    currentAudioUrl = URL.createObjectURL(file);
    const audioElement = document.getElementById('transcriptAudio');
    if (audioElement) audioElement.src = currentAudioUrl;
}

function clearAll() { selectedFile = null; fileInfo.innerHTML = ''; audioFile.value = ''; transcribeBtn.disabled = true; }
function cancelUpload() { clearAll(); document.getElementById('progressSection').style.display = 'none'; }

// ========== START TRANSCRIPTION ==========
async function startTranscription() {
    if (!selectedFile) { showNotification('Please select a file first', 'error'); return; }

    const progressSection = document.getElementById('progressSection');
    const progressBar = document.getElementById('progressBar');
    const progressPercentage = document.getElementById('progressPercentage');

    progressSection.style.display = 'block';
    transcribeBtn.disabled = true;

    const formData = new FormData();
    formData.append('audio', selectedFile);
    let interval;
    formData.append('language', document.getElementById('autoDetect').checked ? 'auto' : document.getElementById('languageSelect').value);

    try {
        let progress = 0;
        interval = setInterval(() => { progress += 5; if(progress <= 90) { progressBar.style.width = `${progress}%`; progressPercentage.textContent = `${progress}%`; } }, 500);

        const response = await fetch('/api/transcribe', { method: 'POST', body: formData });
        clearInterval(interval);

        if (!response.ok) throw new Error((await response.json()).error || 'Transcription failed');

        const data = await response.json();
        if (data.success) {
            progressBar.style.width = '100%';
            progressPercentage.textContent = '100%';

            currentTranscript = data.transcript;
            syncCurrentTranscriptId(data.db_id);

            setTimeout(() => {
                progressSection.style.display = 'none';
                displayTranscript(data.transcript);
                showNotification('Transcription completed successfully!', 'success');
                loadTranscripts();
            }, 500);
        }
    } catch (error) {
        clearInterval(interval);
        progressSection.style.display = 'none';
        showNotification(error.message, 'error');
    } finally { transcribeBtn.disabled = false; }
}

// ========== LOAD TRANSCRIPTS ==========
       async function loadTranscripts() {
    try {
const response = await fetch('/api/transcripts');
const data = await response.json();
const recentList = document.getElementById('recentTranscriptsList');

// 1. Handle Empty State
if (!data.success || !data.transcripts || data.transcripts.length === 0) {
    recentList.innerHTML = `<div class="empty-state"><i class="fas fa-file-audio"></i><p>No transcriptions yet. Upload your first file.</p></div>`;
    return; // Function stops here if no files exist
}

// 2. Update the "Recent" UI List
const recent = data.transcripts.slice(0, 5);
let totalDuration = 0;
const languages = new Set();

recentList.innerHTML = recent.map(t => {
    totalDuration += t.duration || 0;
    if (t.language_name) languages.add(t.language_name);
    return `
        <div class="recent-item" data-id="${t.id}">
            <div class="recent-icon"><i class="fas fa-file-audio"></i></div>
            <div class="recent-details" onclick="loadTranscriptFromDB(${t.id})">
                <div class="recent-title">${escapeHtml(t.title || t.filename)}</div>
                <div class="recent-meta">
                    <span><i class="fas fa-clock"></i> ${formatDuration(t.duration)}</span>
                    <span><i class="fas fa-user-friends"></i> ${t.speaker_count || 0}</span>
                </div>
            </div>
            <span class="language-badge">${escapeHtml(t.language_name || t.language || 'EN')}</span>
            <div class="recent-actions-menu">
                <button class="action-icon" onclick="event.stopPropagation(); viewTranscript(${t.id})" title="View"><i class="fas fa-eye"></i></button>
                <button class="action-icon" onclick="event.stopPropagation(); downloadTranscript(${t.id})" title="Download"><i class="fas fa-download"></i></button>
                <button class="action-icon" onclick="event.stopPropagation(); showRenameModal(${t.id}, ${escapeHtml(JSON.stringify(t.title || t.filename))})" title="Rename"><i class="fas fa-edit"></i></button>
                <button class="action-icon" onclick="event.stopPropagation(); shareTranscriptItem(${t.id}, ${escapeHtml(JSON.stringify(t.title || t.filename))})" title="Share"><i class="fas fa-share-alt"></i></button>
                <button class="action-icon delete" onclick="event.stopPropagation(); deleteTranscriptItem(${t.id})" title="Delete"><i class="fas fa-trash"></i></button>
            </div>
        </div>
    `;
}).join('');

// 5. Update Stat Counters
document.getElementById('totalFiles').textContent = data.transcripts.length;
document.getElementById('totalDuration').textContent = Math.floor(totalDuration / 60);
document.getElementById('totalLanguages').textContent = languages.size || '0';

    } catch (error) {
console.error('Failed to load transcripts:', error);
    }
}

// ========== TRANSCRIPT CRUD ==========
async function loadTranscriptFromDB(id) {
    try {
        const response = await fetch(`/api/transcripts/${id}`);
        const data = await response.json();
        if (data.success) {
            currentTranscript = data.transcript.full_data;
            currentTranscript.speakerNames = data.transcript.speaker_mapping || {};
            syncCurrentTranscriptId(data.transcript.id);
            currentAudioUrl = data.transcript.audio_url || null;
            displayTranscript(currentTranscript);
            showNotification('Transcript loaded!', 'success');
            document.querySelector('.results-card').scrollIntoView({ behavior: 'smooth' });
        }
    } catch (error) {
        showNotification('Failed to load transcript', 'error');
    }
}

async function viewTranscript(id) { await loadTranscriptFromDB(id); }

async function downloadTranscript(id) {
    try {
        const response = await fetch(`/api/transcripts/${id}/export/txt`);
        if (!response.ok) {
            const err = await response.json().catch(() => ({}));
            throw new Error(err.error || 'Download failed');
        }
        const blob = await response.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `transcript_${id}.txt`;
        a.click();
        URL.revokeObjectURL(url);
        showNotification('Download started!', 'success');
    } catch (error) {
        showNotification('Download failed', 'error');
    }
}

function showRenameModal(transcriptId, currentName) {
    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.innerHTML = `
        <div class="modal-container">
            <div class="modal-header">
                <h3><i class="fas fa-edit"></i> Rename Transcript</h3>
                <button class="modal-close" onclick="this.closest('.modal-overlay').remove()"><i class="fas fa-times"></i></button>
            </div>
            <div class="modal-body">
                <input type="text" class="modal-input" id="newName" value="${escapeHtml(currentName)}">
                <div class="modal-buttons">
                    <button class="modal-btn-secondary" onclick="this.closest('.modal-overlay').remove()">Cancel</button>
                    <button class="modal-btn-primary" id="confirmRename">Rename</button>
                </div>
            </div>
        </div>
    `;
    document.body.appendChild(modal);
    document.getElementById('confirmRename').onclick = async () => {
        const newName = document.getElementById('newName').value.trim();
        if (newName) {
            await renameTranscript(transcriptId, newName);
            modal.remove();
        }
    };
}

function speakerName(speaker) {
    return currentTranscript?.speakerNames?.[speaker] || speaker;
}

function renameSpeaker(speaker) {
    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.innerHTML = `
        <form class="modal-container">
            <div class="modal-header"><h3>Rename speaker</h3></div>
            <label for="speakerNewName">Name</label>
            <input type="text" id="speakerNewName" value="${escapeHtml(speakerName(speaker))}" required>
            <div class="modal-buttons">
                <button type="button" class="modal-btn secondary" onclick="this.closest('.modal-overlay').remove()">Cancel</button>
                <button class="modal-btn primary">Save</button>
            </div>
        </form>
    `;
    document.body.appendChild(modal);
    document.getElementById('speakerNewName').select();
    modal.querySelector('form').addEventListener('submit', async (event) => {
        event.preventDefault();
        const name = document.getElementById('speakerNewName').value.trim();
        if (!name) return;
        const names = { ...currentTranscript.speakerNames, [speaker]: name };
        try {
            const response = await fetch(`/api/transcripts/${currentTranscriptId}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ speaker_mapping: names })
            });
            const data = await response.json();
            if (!data.success) throw new Error(data.error);
            currentTranscript.speakerNames = names;
            displayTranscript(currentTranscript);
            showNotification('Speaker renamed', 'success');
        } catch (error) {
            showNotification(`Name not saved: ${error.message}`, 'error');
        }
        modal.remove();
    });
}

async function renameTranscript(id, newName) {
    try {
        const response = await fetch(`/api/transcripts/${id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ title: newName })
        });
        if ((await response.json()).success) {
            showNotification('Renamed!', 'success');
            loadTranscripts();
        }
    } catch (error) { showNotification('Rename failed', 'error'); }
}

async function deleteTranscriptItem(id) {
    if (!confirm('Delete this transcript?')) return;
    try {
        const response = await fetch(`/api/transcripts/${id}`, { method: 'DELETE' });
        if ((await response.json()).success) {
            showNotification('Deleted!', 'success');
            loadTranscripts();
            if (currentTranscriptId === id) {
                syncCurrentTranscriptId(null);
                document.getElementById('transcriptPlaceholder').style.display = 'block';
                document.getElementById('transcriptDisplay').style.display = 'none';
                document.getElementById('resultsActions').style.display = 'none';
                document.getElementById('quickModules').style.display = 'none';
            }
        }
    } catch (error) { showNotification('Delete failed', 'error'); }
}

function shareTranscriptItem(id, title) {
    if (navigator.share) {
        navigator.share({ title: title, text: `Check out this transcript: ${title}`, url: window.location.href });
    } else {
        navigator.clipboard.writeText(`${title} - ${window.location.href}`);
        showNotification('Link copied!', 'success');
    }
}

// ========== STORAGE FUNCTIONS ==========
function saveHighlightToStorage(highlight) {
    const key = `highlights_${currentTranscriptId}`;
    const existing = JSON.parse(localStorage.getItem(key) || '[]');
    existing.push(highlight);
    localStorage.setItem(key, JSON.stringify(existing));
}

function saveNoteToStorage(note) {
    const key = `notes_${currentTranscriptId}`;
    const existing = JSON.parse(localStorage.getItem(key) || '[]');
    existing.push(note);
    localStorage.setItem(key, JSON.stringify(existing));
}

// ========== TAB SWITCHING ==========
function switchTab(tabName) {
    document.querySelectorAll('.tab-content').forEach(tab => tab.classList.remove('active'));
    document.querySelectorAll('.tab-btn').forEach(btn => btn.classList.remove('active'));
    document.getElementById(`tab-${tabName}`).classList.add('active');
    event.target.classList.add('active');

    if (tabName === 'speakers') loadSpeakerStats();
    if (tabName === 'highlights') loadHighlightsFromStorage();
    if (tabName === 'notes') loadNotesFromStorage();
}

function loadSpeakerStats() {
    if (!currentTranscript) return;
    const speakerStats = {};
    currentTranscript.segments.forEach(segment => {
        const speaker = segment.speaker;
        if (!speakerStats[speaker]) speakerStats[speaker] = { words: 0, segments: 0 };
        speakerStats[speaker].words += segment.text.split(' ').length;
        speakerStats[speaker].segments++;
    });
    const speakerList = document.getElementById('speakerList');
    speakerList.innerHTML = Object.entries(speakerStats).map(([speaker, stats]) => `
        <div class="speaker-block">
            <div class="speaker-header">${escapeHtml(speakerName(speaker))}</div>
            <div class="speaker-text">${stats.segments} segments • ${stats.words} words</div>
        </div>
    `).join('');
}

function loadHighlightsFromStorage() {
    const key = `highlights_${currentTranscriptId}`;
    const highlights = JSON.parse(localStorage.getItem(key) || '[]');
    const highlightsList = document.getElementById('highlightsList');

    if (highlights.length === 0) {
        highlightsList.innerHTML = '<p class="empty">No highlights yet. Click on any word or sentence to highlight it.</p>';
        return;
    }

    highlightsList.innerHTML = highlights.map(h => `
        <div class="speaker-block" style="border-left-color: ${h.color === 'yellow' ? '#f0c068' : h.color === 'green' ? '#7fd6a4' : '#ff7b74'}">
            <div class="speaker-header"><i class="fas fa-highlighter"></i> ${h.type === 'word' ? 'Word' : 'Sentence'} Highlight (${h.color})</div>
            <div class="speaker-text">${escapeHtml(h.text)}</div>
            <div class="timestamp">${new Date(h.timestamp).toLocaleString()}</div>
            <button class="icon-btn" onclick="removeHighlight(${h.id})"><i class="fas fa-trash"></i> Remove</button>
        </div>
    `).join('');
}

function removeHighlight(highlightId) {
    const key = `highlights_${currentTranscriptId}`;
    let highlights = JSON.parse(localStorage.getItem(key) || '[]');
    highlights = highlights.filter(h => h.id !== highlightId);
    localStorage.setItem(key, JSON.stringify(highlights));
    loadHighlightsFromStorage();
    showNotification('Highlight removed', 'success');
}

function loadNotesFromStorage() {
    const key = `notes_${currentTranscriptId}`;
    const notes = JSON.parse(localStorage.getItem(key) || '[]');
    const notesList = document.getElementById('notesList');

    if (notes.length === 0) {
        notesList.innerHTML = '<p class="empty">No notes yet. Double-click on any word or click Add Note to add a note.</p>';
        return;
    }

    notesList.innerHTML = notes.map(n => `
        <div class="speaker-block">
            <div class="speaker-header"><i class="fas fa-sticky-note"></i> Note</div>
            <div class="speaker-text"><strong>Reference:</strong> ${escapeHtml(n.text)}</div>
            <div class="speaker-text" style="margin-top: 8px;"><strong>Note:</strong> ${escapeHtml(n.note)}</div>
            <div class="timestamp">${new Date(n.timestamp).toLocaleString()}</div>
            <button class="icon-btn" onclick="removeNote(${n.id})"><i class="fas fa-trash"></i> Delete</button>
        </div>
    `).join('');
}

function removeNote(noteId) {
    const key = `notes_${currentTranscriptId}`;
    let notes = JSON.parse(localStorage.getItem(key) || '[]');
    notes = notes.filter(n => n.id !== noteId);
    localStorage.setItem(key, JSON.stringify(notes));
    loadNotesFromStorage();
    showNotification('Note deleted', 'success');
}

// ========== TRANSLATION FUNCTIONS ==========
async function translateFullTranscript() {
    if (!currentTranscript) { showNotification('No transcript available', 'error'); return; }

    const targetLang = document.getElementById('translateTargetLang').value;
    const fullText = currentTranscript.segments.map(s => s.text).join('\n');
    const translationResult = document.getElementById('translationResult');
    translationResult.style.display = 'block';
    translationResult.innerHTML = '<div style="text-align: center;"><i class="fas fa-circle-notch fa-spin"></i> Translating...</div>';

    try {
        const response = await fetch('/api/translate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text: fullText, target_lang: targetLang })
        });
        const data = await response.json();
        if (data.success) {
            translationResult.innerHTML = `<div class="speaker-block"><div class="speaker-header"><i class="fas fa-language"></i> Translation (${escapeHtml(targetLang.toUpperCase())})</div><div class="speaker-text" style="white-space: pre-wrap;">${escapeHtml(data.translation)}</div></div>`;
            showNotification('Translation completed!', 'success');
        } else {
            throw new Error(data.error || 'Translation failed');
        }
    } catch (error) {
        translationResult.innerHTML = `<p style="color: var(--bad);">${escapeHtml(error.message)}</p>`;
    }
}

async function translateSegment(segmentIndex) {
    const segment = currentTranscript.segments[segmentIndex];
    const targetLang = prompt('Enter target language:\nhi - Hindi\nmr - Marathi\nta - Tamil\nte - Telugu\nbn - Bengali\nen - English', 'hi');
    if (!targetLang) return;

    const translationDiv = document.getElementById(`text-${segmentIndex}`);
    const originalText = translationDiv.innerHTML;
    translationDiv.innerHTML = '<i class="fas fa-circle-notch fa-spin"></i> Translating...';

    try {
        const response = await fetch('/api/translate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text: segment.text, target_lang: targetLang })
        });
        const data = await response.json();
        if (data.success) {
            translationDiv.innerHTML = `${escapeHtml(data.translation)}<br><small style="color: var(--muted); display: block; margin-top: 8px;">Original: ${escapeHtml(segment.text)}</small>`;
            showNotification('Segment translated!', 'success');
        } else {
            throw new Error(data.error || 'Translation failed');
        }
    } catch (error) {
        translationDiv.innerHTML = originalText;
        showNotification(error.message, 'error');
    }
}

function exportAs(format) {
    if (!currentTranscript) return;
    const text = currentTranscript.segments.map(s => `${speakerName(s.speaker)}: ${s.text}`).join('\n\n');
    const blob = new Blob([text], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `transcript_${new Date().toISOString().slice(0,10)}.${format}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    showNotification('Downloaded!', 'success');
}

function copyTranscript() {
    if (!currentTranscript) return;
    const text = currentTranscript.segments.map(s => `${speakerName(s.speaker)}: ${s.text}`).join('\n\n');
    navigator.clipboard.writeText(text);
    showNotification('Copied!', 'success');
}

function shareTranscript() {
    if (navigator.share && currentTranscript) {
        const text = currentTranscript.segments.map(s => `${speakerName(s.speaker)}: ${s.text}`).join('\n\n');
        navigator.share({ title: 'Transcript', text: text });
    } else { showNotification('Copy manually', 'info'); }
}

document.getElementById('autoDetect').addEventListener('change', function(e) {
    const languageSelect = document.getElementById('languageSelect');
    languageSelect.disabled = this.checked;
});

syncCurrentTranscriptId(localStorage.getItem('currentTranscriptId'));
loadTranscripts();

// The dashboard links here with ?id=
const linkedTranscript = new URLSearchParams(window.location.search).get('id');
if (linkedTranscript) loadTranscriptFromDB(Number(linkedTranscript));
