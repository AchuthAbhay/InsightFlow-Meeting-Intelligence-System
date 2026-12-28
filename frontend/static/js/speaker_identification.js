// ========== SPEAKER IDENTIFICATION FUNCTIONALITY ==========

// Check login

// DOM Elements
const transcriptSelect = document.getElementById('transcriptSelect');
const analyzeBtn = document.getElementById('analyzeBtn');
const speakersGrid = document.getElementById('speakersGrid');
const speakersCount = document.getElementById('speakersCount');
const analysisContent = document.getElementById('analysisContent');
const timelineGrid = document.getElementById('timelineGrid');
const timelineLegend = document.getElementById('timelineLegend');
const timelineLabels = document.getElementById('timelineLabels');
const pieChart = document.getElementById('pieChart');
const distributionList = document.getElementById('distributionList');
const speakingTime = document.getElementById('speakingTime');
const avgTurnLength = document.getElementById('avgTurnLength');
const longestTurn = document.getElementById('longestTurn');
const wordsPerMinute = document.getElementById('wordsPerMinute');
const questionsAsked = document.getElementById('questionsAsked');
const totalSpeakers = document.getElementById('totalSpeakers');
const totalSegments = document.getElementById('totalSegments');
const avgConfidence = document.getElementById('avgConfidence');
const totalTalkTime = document.getElementById('totalTalkTime');

let transcriptsList = [];
let selectedSpeakerId = null;
let currentTranscriptData = null;
let detectedSpeakers = [];
let analyzedTranscript = null; // the transcript detectedSpeakers came from

const speakerColors = [
    'var(--accent)',
    'var(--good)',
    'var(--warn)',
    'var(--bad)',
    'var(--violet)'
];

// ========== HELPER FUNCTIONS ==========

function formatTime(ms) {
    if (!ms) return '00:00';
    const seconds = Math.floor(ms / 1000);
    const minutes = Math.floor(seconds / 60);
    const remainingSeconds = seconds % 60;
    return `${minutes.toString().padStart(2, '0')}:${remainingSeconds.toString().padStart(2, '0')}`;
}

// Format milliseconds as 1m 5s; speakers in live transcripts have no timing
function formatDuration(ms) {
    if (!ms) return 'N/A';
    const seconds = Math.round(ms / 1000);
    return seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
}

function formatPercent(value) {
    return value === null ? 'N/A' : `${value}%`;
}

function average(values) {
    return values.length ? values.reduce((sum, v) => sum + v, 0) / values.length : null;
}

// ========== LOAD TRANSCRIPTS FROM BACKEND ==========
async function loadTranscripts() {
    try {
        console.log('Loading transcripts...');
        const response = await fetch('/api/transcripts');
        const data = await response.json();
        console.log('Transcripts response:', data);

        if (data.success && data.transcripts && data.transcripts.length > 0) {
            transcriptsList = data.transcripts;
            const select = document.getElementById('transcriptSelect');
            let options = '<option value="">Choose a transcript...</option>';

            transcriptsList.forEach(t => {
                const date = t.created_at ? new Date(t.created_at + 'Z').toLocaleDateString() : '';
                options += `<option value="${t.id}">${escapeHtml(t.title || t.filename)} - ${escapeHtml(t.language_name || t.language || 'English')} (${date})</option>`;
            });

            select.innerHTML = options;
            showNotification(`Loaded ${transcriptsList.length} transcripts`, 'success');
        } else {
            const select = document.getElementById('transcriptSelect');
            select.innerHTML = '<option value="">No transcripts found. Please upload audio first.</option>';
            showNotification('No transcripts found. Please upload audio in the Upload & Transcribe page.', 'info');
        }
    } catch (error) {
        console.error('Failed to load transcripts:', error);
        const select = document.getElementById('transcriptSelect');
        select.innerHTML = '<option value="">Error loading transcripts. Please try again.</option>';
        showNotification('Failed to load transcripts. Please check your connection.', 'error');
    }
}

async function loadSelectedTranscript() {
    const select = document.getElementById('transcriptSelect');
    const selectedId = select.value;

    currentTranscriptData = null;
    if (!selectedId) return;

    try {
        showNotification('Loading transcript details...', 'info');
        const response = await fetch(`/api/transcripts/${selectedId}`);
        const data = await response.json();

        if (select.value !== selectedId) return; // another one was picked meanwhile

        if (data.success && data.transcript) {
            currentTranscriptData = data.transcript;

            showNotification(`Loaded: ${currentTranscriptData.title || currentTranscriptData.filename}`, 'success');
        } else {
            showNotification('Failed to load transcript details', 'error');
        }
    } catch (error) {
        console.error('Error loading transcript:', error);
        showNotification('Failed to load transcript', 'error');
    }
}

// ========== ANALYZE SPEAKERS ==========
async function analyzeSpeakers() {
    if (!currentTranscriptData) {
        showNotification('Please select a transcript first', 'error');
        return;
    }

    const segments = currentTranscriptData.full_data?.segments || [];

    if (segments.length === 0) {
        showNotification('No speaker segments found in this transcript. The transcript may not have speaker diarization data.', 'error');
        return;
    }

    processSpeakerSegments(currentTranscriptData, segments);
}

// ========== PROCESS SPEAKER SEGMENTS ==========
function processSpeakerSegments(transcript, segments) {
    const names = transcript.speaker_mapping || {};
    // Caption-based transcripts store a fixed guess, not a measured confidence
    const hasConfidence = transcript.full_data.metadata?.source !== 'youtube_captions';
    const segmentsBySpeaker = new Map();

    segments.forEach(segment => {
        const speaker = segment.speaker || 'Unknown';
        if (!segmentsBySpeaker.has(speaker)) segmentsBySpeaker.set(speaker, []);
        segmentsBySpeaker.get(speaker).push(segment);
    });

    analyzedTranscript = transcript;
    detectedSpeakers = [...segmentsBySpeaker].map(([originalId, own], index) => {
        const text = own.map(s => s.text || '').join(' ');
        const turns = own.map(s => (s.end || 0) - (s.start || 0)).filter(ms => ms > 0);
        const confidence = hasConfidence
            ? average(own.map(s => s.confidence).filter(c => typeof c === 'number'))
            : null;

        return {
            id: `speaker_${index + 1}`,
            originalId,
            displayName: names[originalId] || originalId,
            segments: own,
            segmentCount: own.length,
            confidence: confidence === null ? null : Math.round(confidence * 100),
            wordCount: text.split(/\s+/).filter(Boolean).length,
            questions: (text.match(/[?？؟]+/g) || []).length,
            talkTime: turns.reduce((sum, ms) => sum + ms, 0),
            avgTurn: average(turns),
            longestTurn: Math.max(0, ...turns)
        };
    }).sort((a, b) => b.talkTime - a.talkTime || b.wordCount - a.wordCount);

    updateStats();
    updateSpeakersList();
    selectSpeaker(detectedSpeakers[0].id);
    showNotification(`Identified ${detectedSpeakers.length} speakers from ${segments.length} segments`, 'success');
}

// ========== UPDATE SPEAKERS LIST ==========
function updateSpeakersList() {
    if (!speakersGrid) return;

    if (detectedSpeakers.length === 0) {
        speakersGrid.innerHTML = `
            <div class="empty-state">
                <i class="fas fa-user-friends"></i>
                <p>No speakers detected. Select a transcript and click identify.</p>
            </div>
        `;
        if (speakersCount) speakersCount.textContent = '0 speakers';
        return;
    }

    if (speakersCount) speakersCount.textContent = `${detectedSpeakers.length} speaker${detectedSpeakers.length !== 1 ? 's' : ''}`;

    speakersGrid.innerHTML = detectedSpeakers.map(speaker => {
        const confidenceClass =
            speaker.confidence >= 85 ? 'high-confidence' :
            speaker.confidence >= 70 ? 'medium-confidence' : 'low-confidence';

        // Get initials for avatar
        const initials = speaker.displayName.split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase();

        return `
        <div class="speaker-card ${selectedSpeakerId === speaker.id ? 'selected' : ''}" onclick="selectSpeaker('${speaker.id}')">
            <div class="speaker-avatar">${escapeHtml(initials)}</div>
            <div class="speaker-name">
                ${escapeHtml(speaker.displayName)}
                <i class="fas fa-pen" onclick="renameSpeaker('${speaker.id}', event)"></i>
            </div>
            ${speaker.confidence === null ? '' : `<div class="confidence-badge ${confidenceClass}" title="How sure the transcription is of this speaker's words">${speaker.confidence}% Confidence</div>`}
            <div class="speaker-stats">
                <div class="speaker-stat">
                    <div class="speaker-stat-value">${formatDuration(speaker.talkTime)}</div>
                    <div class="speaker-stat-label">talk time</div>
                </div>
                <div class="speaker-stat">
                    <div class="speaker-stat-value">${speaker.wordCount}</div>
                    <div class="speaker-stat-label">words</div>
                </div>
            </div>
            <div>
                <button class="action-btn" onclick="event.stopPropagation(); showSpeakerSegments('${speaker.id}')">
                    <i class="fas fa-list"></i> View ${speaker.segmentCount} segments
                </button>
            </div>
        </div>
    `}).join('');
}

// ========== SELECT SPEAKER ==========
function selectSpeaker(speakerId) {
    selectedSpeakerId = speakerId;
    const speaker = detectedSpeakers.find(s => s.id === speakerId);

    if (!speaker) return;

    // Update UI
    document.querySelectorAll('.speaker-card').forEach(card => {
        card.classList.remove('selected');
    });
    const selectedCard = document.querySelector(`.speaker-card[onclick="selectSpeaker('${speakerId}')"]`);
    if (selectedCard) selectedCard.classList.add('selected');

    // Show analysis content
    if (analysisContent) analysisContent.style.display = 'grid';

    // Generate timeline
    generateTimeline(speaker);

    // Generate distribution
    generateDistribution();

    // Update speaker details
    speakingTime.textContent = formatDuration(speaker.talkTime);
    avgTurnLength.textContent = formatDuration(speaker.avgTurn);
    longestTurn.textContent = formatDuration(speaker.longestTurn);
    wordsPerMinute.textContent = speaker.talkTime ? Math.round(speaker.wordCount / (speaker.talkTime / 60000)) : 'N/A';
    questionsAsked.textContent = speaker.questions;
}

// ========== SHOW SPEAKER SEGMENTS IN MODAL ==========
function showSpeakerSegments(speakerId) {
    const speaker = detectedSpeakers.find(s => s.id === speakerId);
    if (!speaker || !speaker.segments || speaker.segments.length === 0) {
        showNotification('No segments found for this speaker', 'error');
        return;
    }

    const modal = document.createElement('div');
    modal.className = 'modal';
    modal.innerHTML = `
        <div class="modal-content large">
            <div class="modal-header">
                <h3><i class="fas fa-comments"></i> ${escapeHtml(speaker.displayName)} - Segments (${speaker.segments.length})</h3>
                <button class="close-modal" onclick="this.closest('.modal').remove()">&times;</button>
            </div>
            ${speaker.segments.map((seg) => `
                <div class="quote"><small>${formatTime(seg.start || 0)} - ${formatTime(seg.end || 0)}</small>${escapeHtml(seg.text || '')}</div>
            `).join('')}
            <div class="modal-actions" style="margin-top: 16px;">
                <button class="modal-btn secondary" onclick="this.closest('.modal').remove()">Close</button>
                <button class="modal-btn primary" onclick="copySegmentsToClipboard('${speakerId}')">Copy All</button>
            </div>
        </div>
    `;
    document.body.appendChild(modal);
}

function copySegmentsToClipboard(speakerId) {
    const speaker = detectedSpeakers.find(s => s.id === speakerId);
    if (!speaker) return;

    const text = speaker.segments.map((seg, idx) => 
        `[${formatTime(seg.start || 0)} - ${formatTime(seg.end || 0)}] ${seg.text || ''}`
    ).join('\n\n');

    navigator.clipboard.writeText(text);
    showNotification('Segments copied to clipboard!', 'success');
    document.querySelector('.modal')?.remove();
}

// ========== GENERATE TIMELINE ==========
function generateTimeline(selectedSpeaker) {
    if (!timelineGrid || !timelineLegend) return;

    // Generate legend
    timelineLegend.innerHTML = detectedSpeakers.slice(0, 5).map((s, i) => `
        <div class="legend-item">
            <div class="legend-color" style="background: ${speakerColors[i % speakerColors.length]};"></div>
            <span>${escapeHtml(s.displayName)}</span>
        </div>
    `).join('');

    // Place every segment at its real position; other speakers are dimmed
    const total = Math.max(0, ...detectedSpeakers.flatMap(s => s.segments.map(seg => seg.end || 0)));
    if (total === 0) {
        timelineGrid.innerHTML = '<p style="color: var(--muted);">This transcript has no timing information.</p>';
        timelineLabels.innerHTML = '';
        return;
    }

    timelineGrid.innerHTML = detectedSpeakers.map((speaker, i) => speaker.segments.map(seg => {
        const start = seg.start || 0;
        const end = seg.end || 0;
        return `<div class="timeline-block"
                  style="left: ${start / total * 100}%; width: ${Math.max(0, end - start) / total * 100}%; background: ${speakerColors[i % speakerColors.length]}; opacity: ${speaker.id === selectedSpeaker.id ? 1 : 0.35};"
                  title="${escapeHtml(speaker.displayName)} · ${formatTime(start)} - ${formatTime(end)}">
                </div>`;
    }).join('')).join('');

    timelineLabels.innerHTML = [0, 0.2, 0.4, 0.6, 0.8, 1]
        .map(part => `<span>${formatTime(total * part)}</span>`).join('');
}

// ========== GENERATE DISTRIBUTION ==========
function generateDistribution() {
    if (!pieChart || !distributionList) return;

    // Share of talk time, or of words when the transcript has no timing
    const amount = (s) => detectedSpeakers.some(d => d.talkTime) ? s.talkTime : s.wordCount;
    const total = detectedSpeakers.reduce((sum, s) => sum + amount(s), 0) || 1;
    let cumulativePercent = 0;
    let gradientParts = [];

    detectedSpeakers.slice(0, 5).forEach((speaker, i) => {
        const percent = amount(speaker) / total * 100;
        const start = cumulativePercent;
        cumulativePercent += percent;
        gradientParts.push(`${speakerColors[i % speakerColors.length]} ${start}% ${cumulativePercent}%`);
    });

    if (cumulativePercent < 100) {
        gradientParts.push(`var(--muted) ${cumulativePercent}% 100%`); // everyone else
    }

    pieChart.style.background = `conic-gradient(${gradientParts.join(', ')})`;

    // Generate distribution list
    distributionList.innerHTML = detectedSpeakers.slice(0, 5).map((speaker, i) => `
        <div class="distribution-item">
            <div class="distribution-color" style="background: ${speakerColors[i % speakerColors.length]};"></div>
            <span class="distribution-name">${escapeHtml(speaker.displayName)}</span>
            <div class="distribution-bar">
                <div class="distribution-fill" style="width: ${Math.round(amount(speaker) / total * 100)}%; background: ${speakerColors[i % speakerColors.length]};"></div>
            </div>
            <span class="distribution-percent">${Math.round(amount(speaker) / total * 100)}%</span>
        </div>
    `).join('');
}

// ========== UPDATE STATS ==========
function updateStats() {
    const segments = detectedSpeakers.flatMap(s => s.segments);
    const confidences = detectedSpeakers.filter(s => s.confidence !== null);
    const words = confidences.reduce((sum, s) => sum + s.wordCount, 0);
    // Weighted by words, so a speaker who said one word counts for little
    const avgConf = words
        ? Math.round(confidences.reduce((sum, s) => sum + s.confidence * s.wordCount, 0) / words)
        : null;

    totalSpeakers.textContent = detectedSpeakers.length;
    totalSegments.textContent = segments.length;
    avgConfidence.textContent = formatPercent(avgConf);
    totalTalkTime.textContent = formatDuration(detectedSpeakers.reduce((sum, s) => sum + s.talkTime, 0));
}

// ========== RENAME SPEAKER ==========
function renameSpeaker(speakerId, event) {
    event.stopPropagation();

    const speaker = detectedSpeakers.find(s => s.id === speakerId);
    if (!speaker) return;

    const modal = document.createElement('div');
    modal.className = 'modal';
    modal.id = 'renameModal';

    modal.innerHTML = `
        <div class="modal-content">
            <div class="modal-header">
                <h3><i class="fas fa-edit"></i> Rename Speaker</h3>
                <button class="close-modal" onclick="closeModal('renameModal')">&times;</button>
            </div>
            <div class="modal-field">
                <label>Speaker Name</label>
                <input type="text" id="newSpeakerName" value="${escapeHtml(speaker.displayName)}" placeholder="Enter speaker name...">
            </div>
            <div class="modal-actions">
                <button class="modal-btn primary" onclick="saveSpeakerName('${speakerId}')">Save</button>
                <button class="modal-btn secondary" onclick="closeModal('renameModal')">Cancel</button>
            </div>
        </div>
    `;

    document.body.appendChild(modal);
}

// Save names with the transcript, then redraw
async function saveNames(newNames) {
    const names = { ...analyzedTranscript.speaker_mapping, ...newNames };
    try {
        const response = await fetch(`/api/transcripts/${analyzedTranscript.id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ speaker_mapping: names })
        });
        const data = await response.json();
        if (!data.success) throw new Error(data.error);
    } catch (error) {
        showNotification(`Names not saved: ${error.message}`, 'error');
        return false;
    }

    analyzedTranscript.speaker_mapping = names;
    detectedSpeakers.forEach(s => s.displayName = names[s.originalId] || s.originalId);
    updateSpeakersList();
    selectSpeaker(selectedSpeakerId);
    return true;
}

async function saveSpeakerName(speakerId) {
    const newName = document.getElementById('newSpeakerName')?.value.trim();
    if (!newName) {
        showNotification('Please enter a name', 'error');
        return;
    }

    const speaker = detectedSpeakers.find(s => s.id === speakerId);
    if (speaker && await saveNames({ [speaker.originalId]: newName })) {
        showNotification('Speaker renamed successfully', 'success');
    }

    closeModal('renameModal');
}

function renameAllSpeakers() {
    const modal = document.createElement('div');
    modal.className = 'modal';
    modal.id = 'renameAllModal';

    modal.innerHTML = `
        <div class="modal-content">
            <div class="modal-header">
                <h3><i class="fas fa-edit"></i> Rename All Speakers</h3>
                <button class="close-modal" onclick="closeModal('renameAllModal')">&times;</button>
            </div>
            <div class="modal-field">
                <label>Naming Pattern</label>
                <input type="text" id="namePattern" value="Speaker" placeholder="Base name (e.g., Speaker, Participant)">
            </div>
            <p class="note">Speakers will be named: Speaker 1, Speaker 2, etc.</p>
            <div class="modal-actions">
                <button class="modal-btn primary" onclick="applyBulkRename()">Apply</button>
                <button class="modal-btn secondary" onclick="closeModal('renameAllModal')">Cancel</button>
            </div>
        </div>
    `;

    document.body.appendChild(modal);
}

async function applyBulkRename() {
    const pattern = document.getElementById('namePattern')?.value.trim() || 'Speaker';
    const names = Object.fromEntries(detectedSpeakers.map((s, i) => [s.originalId, `${pattern} ${i + 1}`]));

    if (await saveNames(names)) showNotification('Speakers renamed successfully', 'success');
    closeModal('renameAllModal');
}

// ========== EXPORT SPEAKER DATA ==========
function exportSpeakerData() {
    if (detectedSpeakers.length === 0) {
        showNotification('No speaker data to export', 'error');
        return;
    }

    const toMinutes = (ms) => (ms / 60000).toFixed(1);
    const csvRows = [];
    csvRows.push('Speaker Name,Confidence (%),Talk Time (min),Word Count,Segment Count,Questions');

    detectedSpeakers.forEach(speaker => {
        const escapedName = speaker.displayName.replace(/"/g, '""');
        csvRows.push(`"${escapedName}",${speaker.confidence ?? ''},${toMinutes(speaker.talkTime)},${speaker.wordCount},${speaker.segmentCount},${speaker.questions}`);
    });

    csvRows.push('');
    csvRows.push('Summary');
    csvRows.push(`Total Speakers,${detectedSpeakers.length}`);
    csvRows.push(`Total Talk Time,${toMinutes(detectedSpeakers.reduce((sum, s) => sum + s.talkTime, 0))} min`);
    csvRows.push(`Total Segments,${detectedSpeakers.reduce((sum, s) => sum + (s.segmentCount || 0), 0)}`);

    const csv = csvRows.join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `speakers_${new Date().toISOString().slice(0,10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    showNotification('Speaker data exported successfully!', 'success');
}

// ========== CLOSE MODAL ==========
function closeModal(modalId) {
    const modal = document.getElementById(modalId);
    if (modal) modal.remove();
}

// ========== INITIALIZE ==========
document.addEventListener('DOMContentLoaded', async () => {
    await loadTranscripts();

});
