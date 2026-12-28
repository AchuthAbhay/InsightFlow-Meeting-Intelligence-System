// ========== VOICE RECOGNITION ==========
const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
let recognition = null;
let isRecording = false;

if (SpeechRecognition) {
    recognition = new SpeechRecognition();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = 'en-US';

    recognition.onresult = (event) => {
        let finalTranscript = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
            const transcript = event.results[i][0].transcript;
            if (event.results[i].isFinal) {
                finalTranscript += transcript + ' ';
            }
        }
        if (finalTranscript) {
            document.getElementById('sourceText').value += finalTranscript;
            updateCharCount();
        }
    };

    recognition.onerror = (event) => {
        console.error('Speech recognition error:', event.error);
        stopVoiceInput();
        showNotification('Voice recognition error: ' + event.error, 'error');
    };

    recognition.onend = () => {
        stopVoiceInput();
    };
}

function startVoiceInput() {
    if (!recognition) {
        showNotification('Voice recognition not supported in this browser', 'error');
        return;
    }
    try {
        recognition.start();
        isRecording = true;
        document.getElementById('startVoiceBtn').style.display = 'none';
        document.getElementById('stopVoiceBtn').style.display = 'flex';
        document.getElementById('stopVoiceBtn').classList.add('recording');
        showNotification('Listening... Speak now', 'info');
    } catch (error) {
        showNotification('Error starting voice recognition', 'error');
    }
}

function stopVoiceInput() {
    if (recognition && isRecording) {
        try {
            recognition.stop();
        } catch (error) {}
    }
    isRecording = false;
    document.getElementById('startVoiceBtn').style.display = 'flex';
    document.getElementById('stopVoiceBtn').style.display = 'none';
    document.getElementById('stopVoiceBtn').classList.remove('recording');
}

// Text-to-Speech
let currentUtterance = null;

function playSource() {
    const text = document.getElementById('sourceText').value;
    if (!text) { showNotification('No text to read', 'error'); return; }
    stopPlayback();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = document.getElementById('sourceLanguage').value === 'auto' ? 'en-US' : document.getElementById('sourceLanguage').value;
    currentUtterance = utterance;
    speechSynthesis.speak(utterance);
    document.getElementById('playSourceBtn').classList.add('playing');
    utterance.onend = () => document.getElementById('playSourceBtn').classList.remove('playing');
}

function playTarget() {
    const text = document.getElementById('targetText').value;
    if (!text) { showNotification('No translation to read', 'error'); return; }
    stopPlayback();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = document.getElementById('targetLanguage').value;
    currentUtterance = utterance;
    speechSynthesis.speak(utterance);
    document.getElementById('playTargetBtn').classList.add('playing');
    utterance.onend = () => document.getElementById('playTargetBtn').classList.remove('playing');
}

function stopPlayback() {
    if (speechSynthesis.speaking) speechSynthesis.cancel();
    document.getElementById('playSourceBtn').classList.remove('playing');
    document.getElementById('playTargetBtn').classList.remove('playing');
}

async function pasteFromClipboard() {
    try {
        const text = await navigator.clipboard.readText();
        document.getElementById('sourceText').value = text;
        updateCharCount();
        showNotification('Text pasted from clipboard', 'success');
    } catch (err) {
        showNotification('Unable to paste. Check clipboard permissions.', 'error');
    }
}

// ========== TRANSLATION FUNCTIONALITY ==========

// DOM Elements
const sourceTextEl = document.getElementById('sourceText');
const targetTextEl = document.getElementById('targetText');
const sourceLanguageEl = document.getElementById('sourceLanguage');
const targetLanguageEl = document.getElementById('targetLanguage');
const sourceCounterEl = document.getElementById('sourceCounter');
const translateBtnEl = document.getElementById('translateBtn');
const progressSectionEl = document.getElementById('progressSection');
const progressBarEl = document.getElementById('progressBar');
const progressPercentageEl = document.getElementById('progressPercentage');
const progressStatusEl = document.getElementById('progressStatus');
const recentListEl = document.getElementById('recentList');
const historyCountEl = document.getElementById('historyCount');
const fileUploadArea = document.getElementById('fileUploadArea');
const fileInput = document.getElementById('fileInput');
const fileInfo = document.getElementById('fileInfo');
const transcriptSelect = document.getElementById('transcriptSelect');
const transcriptPreview = document.getElementById('transcriptPreview');

let translationHistory = JSON.parse(localStorage.getItem('translationHistory')) || [];
let transcriptsList = [];
let currentInputMode = 'text';
let selectedFile = null;
let currentTranscriptData = null;

// Update stats

// Load transcripts from backend
async function loadTranscriptsFromBackend() {
    try {
        const response = await fetch('/api/transcripts');
        const data = await response.json();
        if (data.success && data.transcripts) {
            transcriptsList = data.transcripts;
            console.log('Loaded transcripts:', transcriptsList.length);
            updateTranscriptSelect();
        }
    } catch (error) {
        console.error('Error loading transcripts:', error);
    }
}

function updateTranscriptSelect() {
    if (!transcriptSelect) return;

    let options = '<option value="">Select a transcript...</option>';

    if (transcriptsList && transcriptsList.length > 0) {
        transcriptsList.forEach(t => {
            const displayName = t.title && t.title.length > 40 ? t.title.substring(0, 40) + '...' : (t.title || 'Untitled');
            const date = t.created_at ? formatDate(t.created_at) : 'Unknown date';
            options += `<option value="${t.id}">${escapeHtml(displayName)} - ${escapeHtml(t.language_name || 'English')} (${date})</option>`;
        });
    } else {
        options += '<option value="" disabled>No transcripts available</option>';
    }

    transcriptSelect.innerHTML = options;
}

async function loadSelectedTranscript() {
    const id = transcriptSelect.value;
    if (!id) {
        transcriptPreview.innerHTML = '<p style="color: var(--muted);">Choose a transcript to preview</p>';
        return;
    }

    try {
        const response = await fetch(`/api/transcripts/${id}`);
        const data = await response.json();
        if (data.success && data.transcript) {
            currentTranscriptData = data.transcript;
            let text = '';

            // Extract text from transcript
            if (currentTranscriptData.full_data && currentTranscriptData.full_data.segments) {
                text = currentTranscriptData.full_data.segments.map(s => s.text).join(' ');
            } else if (currentTranscriptData.segments) {
                text = currentTranscriptData.segments.map(s => s.text).join(' ');
            } else if (currentTranscriptData.full_text) {
                text = currentTranscriptData.full_text;
            }

            if (text) {
                transcriptPreview.innerHTML = `<p>${escapeHtml(text.substring(0, 500))}${text.length > 500 ? '...' : ''}</p>`;
                document.getElementById('sourceText').value = text;
                updateCharCount();
                showNotification(`Loaded transcript: ${currentTranscriptData.title}`, 'success');
            } else {
                transcriptPreview.innerHTML = '<p style="color: var(--muted);">No text content in transcript</p>';
            }
        }
    } catch (error) {
        console.error('Error loading transcript:', error);
        showNotification('Failed to load transcript', 'error');
    }
}

function formatDate(timestamp) {
    try {
        const date = new Date(timestamp);
        const now = new Date();
        const diffDays = Math.ceil(Math.abs(now - date) / (1000 * 60 * 60 * 24));
        if (diffDays === 0) return 'Today';
        if (diffDays === 1) return 'Yesterday';
        if (diffDays < 7) return `${diffDays} days ago`;
        return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    } catch (e) {
        return 'Unknown date';
    }
}

function updateCharCount() {
    const count = sourceTextEl.value.length;
    sourceCounterEl.textContent = `${count} characters`;
}

sourceTextEl.addEventListener('input', updateCharCount);

function switchInputMode(mode) {
    currentInputMode = mode;

    document.querySelectorAll('.input-tab').forEach(tab => {
        tab.classList.remove('active');
    });
    document.getElementById(`tab${mode.charAt(0).toUpperCase() + mode.slice(1)}`).classList.add('active');

    document.getElementById('textMode').style.display = 'none';
    document.getElementById('transcriptMode').style.display = 'none';
    document.getElementById('fileMode').style.display = 'none';

    document.getElementById(`${mode}Mode`).style.display = 'block';

    if (mode === 'transcript') {
        loadTranscriptsFromBackend();
    }
}

// File upload handling
fileUploadArea.addEventListener('click', () => fileInput.click());

fileUploadArea.addEventListener('dragover', (e) => {
    e.preventDefault();
    fileUploadArea.classList.add('dragging');
});

fileUploadArea.addEventListener('dragleave', () => {
    fileUploadArea.classList.remove('dragging');
});

fileUploadArea.addEventListener('drop', (e) => {
    e.preventDefault();
    fileUploadArea.classList.remove('dragging');
    if (e.dataTransfer.files.length > 0) {
        handleFileSelection(e.dataTransfer.files[0]);
    }
});

fileInput.addEventListener('change', (e) => {
    if (e.target.files.length > 0) {
        handleFileSelection(e.target.files[0]);
    }
});

async function handleFileSelection(file) {
    const validTypes = ['text/plain', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/pdf'];
    const maxSize = 10 * 1024 * 1024;

    if (!validTypes.includes(file.type) && !file.name.match(/\.(txt|doc|docx|pdf)$/i)) {
        showNotification('Please upload a valid document file (TXT, DOCX, PDF)', 'error');
        return;
    }

    if (file.size > maxSize) {
        showNotification('File size must be less than 10MB', 'error');
        return;
    }

    selectedFile = file;
    fileInfo.style.display = 'flex';
    fileInfo.innerHTML = `<i class="fas fa-check-circle"></i><span>${escapeHtml(file.name)} (${(file.size / 1024).toFixed(2)} KB)</span>`;

    showNotification('Reading file...', 'info');
    try {
        const { text, warning } = await readDocumentText(file);
        if (selectedFile !== file) return; // another file was picked meanwhile
        sourceTextEl.value = text;
        updateCharCount();
        showNotification(warning || 'File loaded successfully!', warning ? 'info' : 'success');
    } catch (error) {
        if (selectedFile !== file) return;
        selectedFile = null;
        fileInfo.style.display = 'none';
        showNotification(error.message, 'error');
    }
}

function swapLanguages() {
    const sourceVal = sourceLanguageEl.value;
    const targetVal = targetLanguageEl.value;
    sourceLanguageEl.value = targetVal;
    targetLanguageEl.value = sourceVal;

    const source = sourceTextEl.value;
    const target = targetTextEl.value;
    if (target) {
        sourceTextEl.value = target;
        targetTextEl.value = '';
        updateCharCount();
    }
}

function clearAll() {
    sourceTextEl.value = '';
    targetTextEl.value = '';
    updateCharCount();
    selectedFile = null;
    fileInfo.style.display = 'none';
    transcriptSelect.value = '';
    transcriptPreview.innerHTML = '<p style="color: var(--muted);">Choose a transcript to preview</p>';
    showNotification('All cleared', 'info');
}

async function translateText() {
    const text = sourceTextEl.value.trim();
    if (!text) {
        showNotification('Please enter text to translate', 'error');
        return;
    }

    progressSectionEl.style.display = 'block';
    translateBtnEl.disabled = true;

    try {
        let progress = 0;
        const interval = setInterval(() => {
            progress += 10;
            if (progress <= 90) {
                updateProgress(progress, 'Translating...');
            }
        }, 300);

        const response = await fetch('/api/translate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                text: text,
                source_lang: sourceLanguageEl.value,
                target_lang: targetLanguageEl.value
            })
        });

        clearInterval(interval);
        const data = await response.json();

        if (data.success) {
            updateProgress(100, 'Complete!');
            setTimeout(() => {
                progressSectionEl.style.display = 'none';
                targetTextEl.value = data.translation;
                saveToHistory(text, data.translation, data.source_lang, data.target_lang);
                showNotification('Translation completed!', 'success');
                translateBtnEl.disabled = false;
            }, 500);
        } else {
            throw new Error(data.error || 'Translation failed');
        }
    } catch (error) {
        progressSectionEl.style.display = 'none';
        showNotification(error.message, 'error');
        translateBtnEl.disabled = false;
    }
}

function updateProgress(percent, status) {
    progressBarEl.style.width = `${percent}%`;
    progressPercentageEl.textContent = `${percent}%`;
    progressStatusEl.innerHTML = `<i class="fas fa-circle-notch fa-spin"></i><span>${status}</span>`;
}

function saveToHistory(source, target, srcLang, tgtLang) {
    const translationNumber = translationHistory.length + 1;

    const historyItem = {
        id: Date.now().toString(),
        title: `Translation ${translationNumber}`,
        source: source.substring(0, 100) + (source.length > 100 ? '...' : ''),
        target: target.substring(0, 100) + (target.length > 100 ? '...' : ''),
        fullSource: source,
        fullTarget: target,
        sourceLang: srcLang,
        targetLang: tgtLang,
        timestamp: new Date().toISOString(),
        customName: false
    };

    translationHistory.unshift(historyItem);
    if (translationHistory.length > 20) translationHistory.pop();

    // Renumber all translations
    const sorted = [...translationHistory].sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
    sorted.forEach((item, index) => {
        if (!item.customName) item.title = `Translation ${index + 1}`;
    });

    localStorage.setItem('translationHistory', JSON.stringify(translationHistory));
    updateHistoryList();
}

function updateHistoryList() {
    if (!recentListEl) return;

    if (translationHistory.length === 0) {
        recentListEl.innerHTML = `<div class="empty-state"><i class="fas fa-language"></i><p>No translations yet. Start translating to see history.</p></div>`;
        historyCountEl.textContent = '0 items';
        return;
    }

    historyCountEl.textContent = `${translationHistory.length} items`;

    recentListEl.innerHTML = translationHistory.slice(0, 10).map(item => `
        <div class="recent-item" data-id="${item.id}">
            <div class="recent-content" onclick="viewTranslation('${item.id}')">
                <div class="recent-title">${escapeHtml(item.title)}</div>
                <div class="recent-source">${escapeHtml(item.source)}</div>
            </div>
            <div class="recent-actions">
                <button class="recent-action-btn" onclick="viewTranslation('${item.id}')" title="View"><i class="fas fa-eye"></i></button>
                <button class="recent-action-btn" onclick="downloadTranslation('${item.id}', 'txt')" title="Download TXT"><i class="fas fa-file-alt"></i></button>
                <button class="recent-action-btn" onclick="renameTranslation('${item.id}', event)" title="Rename"><i class="fas fa-edit"></i></button>
                <button class="recent-action-btn delete" onclick="deleteTranslation('${item.id}', event)" title="Delete"><i class="fas fa-trash"></i></button>
            </div>
            <div class="recent-time">${formatDate(item.timestamp)}</div>
        </div>
    `).join('');
}

function viewTranslation(id) {
    const item = translationHistory.find(i => i.id === id);
    if (!item) return;
    sourceTextEl.value = item.fullSource || item.source;
    targetTextEl.value = item.fullTarget || item.target;
    updateCharCount();
    if (item.sourceLang && item.sourceLang !== 'auto') sourceLanguageEl.value = item.sourceLang;
    if (item.targetLang) targetLanguageEl.value = item.targetLang;
    showNotification(`Loaded ${item.title}`, 'success');
}

function downloadTranslation(id, format) {
    const item = translationHistory.find(i => i.id === id);
    if (!item) return;
    const text = item.fullTarget || item.target;
    const fileName = `${item.title.replace(/\s+/g, '_').toLowerCase()}`;
    const blob = new Blob([text], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${fileName}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    showNotification(`Downloaded ${item.title}`, 'success');
}

function renameTranslation(id, event) {
    if (event) event.stopPropagation();
    const item = translationHistory.find(i => i.id === id);
    if (!item) return;

    const modal = document.createElement('div');
    modal.className = 'modal';
    modal.innerHTML = `
        <div class="modal-content">
            <div class="modal-header">
                <h3><i class="fas fa-edit"></i> Rename Translation</h3>
                <button class="close-modal" onclick="this.closest('.modal').remove()">&times;</button>
            </div>
            <div class="modal-field">
                <label>New Name</label>
                <input type="text" id="newName" value="${escapeHtml(item.title)}" placeholder="Enter new name...">
            </div>
            <div class="modal-actions">
                <button class="modal-btn primary" onclick="saveNewName('${id}')">Save</button>
                <button class="modal-btn secondary" onclick="this.closest('.modal').remove()">Cancel</button>
            </div>
        </div>
    `;
    document.body.appendChild(modal);
}

function saveNewName(id) {
    const newName = document.getElementById('newName')?.value.trim();
    if (!newName) { showNotification('Please enter a name', 'error'); return; }

    const item = translationHistory.find(i => i.id === id);
    if (item) {
        item.title = newName;
        item.customName = true;
        localStorage.setItem('translationHistory', JSON.stringify(translationHistory));
        updateHistoryList();
        showNotification('Translation renamed successfully', 'success');
    }
    document.querySelector('.modal')?.remove();
}

function deleteTranslation(id, event) {
    if (event) event.stopPropagation();
    if (confirm('Are you sure you want to delete this translation?')) {
        translationHistory = translationHistory.filter(i => i.id !== id);
        localStorage.setItem('translationHistory', JSON.stringify(translationHistory));
        updateHistoryList();
        showNotification('Translation deleted', 'success');
    }
}

function copyTranslation() {
    const text = targetTextEl.value;
    if (!text) { showNotification('No translation to copy', 'error'); return; }
    navigator.clipboard.writeText(text);
    showNotification('Translation copied to clipboard!', 'success');
}

function exportTranslation(format) {
    const text = targetTextEl.value;
    const source = sourceTextEl.value;
    if (!text) { showNotification('No translation to export', 'error'); return; }

    const fileName = `translation_${new Date().toISOString().slice(0,10)}`;

    if (format === 'txt') {
        const blob = new Blob([text], { type: 'text/plain' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${fileName}.txt`;
        a.click();
        URL.revokeObjectURL(url);
        showNotification('TXT file downloaded!', 'success');
    } else if (format === 'pdf') {
        const htmlContent = `
            <!DOCTYPE html>
            <html>
            <head><title>Translation</title><style>body{font-family:Arial;padding:30px;max-width:800px;margin:0 auto;}h1{color:#ff7d3f;}.content{background:#f5f5f5;padding:15px;border-radius:5px;}</style></head>
            <body>
                <h1>Translation</h1>
                <div class="content"><strong>Original:</strong><br>${escapeHtml(source).replace(/\n/g,'<br>')}</div>
                <div class="content"><strong>Translated:</strong><br>${escapeHtml(text).replace(/\n/g,'<br>')}</div>
                <p>Generated by InsightFlow AI on ${new Date().toLocaleString()}</p>
            </body>
            </html>
        `;
        printPage(htmlContent);
    } else if (format === 'doc') {
        const docContent = `
            <!DOCTYPE html>
            <html>
            <head><title>Translation</title><style>body{font-family:'Calibri';padding:30px;}</style></head>
            <body>
                <h1>Translation</h1>
                <p><strong>Original:</strong><br>${escapeHtml(source).replace(/\n/g,'<br>')}</p>
                <p><strong>Translated:</strong><br>${escapeHtml(text).replace(/\n/g,'<br>')}</p>
                <p>Generated by InsightFlow AI on ${new Date().toLocaleString()}</p>
            </body>
            </html>
        `;
        const blob = new Blob([docContent], { type: 'application/msword' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${fileName}.doc`;
        a.click();
        URL.revokeObjectURL(url);
        showNotification('DOC file downloaded!', 'success');
    }
}

// Initialize
document.addEventListener('DOMContentLoaded', async () => {
    await loadTranscriptsFromBackend();
    updateHistoryList();

});
