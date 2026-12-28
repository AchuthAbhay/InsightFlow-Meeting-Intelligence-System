// ========== TTS VARIABLES ==========
let currentUtterance = null;
let currentTTSMode = null;
let currentTranslationText = null;

// ========== TEXT-TO-SPEECH FUNCTIONS ==========
function playTTS(mode) {
    stopTTS();

    let text = '';
    let lang = 'en';

    if (mode === 'original') {
        if (!currentSummary) {
            showNotification('No summary to read', 'error');
            return;
        }
        text = currentSummary;
        lang = selectedOutputLang;
    } else if (mode === 'translation') {
        if (!currentTranslationText) {
            showNotification('No translation to read', 'error');
            return;
        }
        text = currentTranslationText;
        const targetLang = document.getElementById('translateTargetLang').value;
        lang = targetLang;
    }

    if (!text || text.trim() === '') {
        showNotification('No text to read', 'error');
        return;
    }

    const langMap = {
        'hi': 'hi-IN', 'mr': 'hi-IN', 'ta': 'ta-IN', 'te': 'te-IN', 'bn': 'bn-IN',
        'gu': 'hi-IN', 'kn': 'kn-IN', 'ml': 'ml-IN', 'pa': 'pa-IN', 'en': 'en-US',
        'es': 'es-ES', 'fr': 'fr-FR', 'de': 'de-DE', 'it': 'it-IT', 'pt': 'pt-PT',
        'ru': 'ru-RU', 'ja': 'ja-JP', 'ko': 'ko-KR', 'zh': 'zh-CN', 'ar': 'ar-SA'
    };

    const speechLang = langMap[lang] || 'en-US';

    if ('speechSynthesis' in window) {
        currentUtterance = new SpeechSynthesisUtterance(text);
        currentUtterance.lang = speechLang;
        currentUtterance.rate = 0.9;
        currentUtterance.pitch = 1.0;
        currentUtterance.volume = 1.0;

        currentUtterance.onend = function() {
            currentUtterance = null;
            currentTTSMode = null;
            showNotification('Finished reading', 'info');
        };

        currentUtterance.onerror = function() {
            showNotification('TTS error occurred', 'error');
            currentUtterance = null;
        };

        window.speechSynthesis.speak(currentUtterance);
        currentTTSMode = mode;
        showNotification(`Reading ${mode === 'original' ? 'summary' : 'translation'}...`, 'info');
    } else {
        showNotification('Text-to-Speech not supported in this browser', 'error');
    }
}

function stopTTS() {
    if (window.speechSynthesis) {
        window.speechSynthesis.cancel();
        currentUtterance = null;
        currentTTSMode = null;
        showNotification('Stopped reading', 'info');
    }
}

// ========== GLOBAL VARIABLES ==========
let currentSummaryType = 'executive';
let currentSummary = null;
let currentSummaryId = null;
let originalTextLength = 0;
let selectedDocument = null;
let currentInputMode = 'transcript';
let transcriptsList = [];
let summaries = JSON.parse(localStorage.getItem('summaries')) || [];
let selectedOutputLang = 'en';
let selectedOutputLangName = 'English';

// Language selection
function selectLanguage() {
    const select = document.getElementById('outputLanguageSelect');
    selectedOutputLang = select.value;
    selectedOutputLangName = select.options[select.selectedIndex].text.split('(')[0].trim();
    document.getElementById('outputLanguage').textContent = selectedOutputLangName;
    showNotification(`Summary language set to ${selectedOutputLangName}`, 'success');
}

// Switch input tabs
function switchInputTab(mode) {
    currentInputMode = mode;
    document.querySelectorAll('.input-tab').forEach(tab => tab.classList.remove('active'));
    event.target.classList.add('active');
    document.querySelectorAll('.transcript-selector, .text-area-container, .document-upload').forEach(el => el.classList.remove('active'));
    if (mode === 'transcript') {
        document.getElementById('transcriptSelector').classList.add('active');
        loadRecentTranscripts();
    }
    if (mode === 'text') {
        document.getElementById('textAreaContainer').classList.add('active');
        selectedDocument = null;
        document.getElementById('documentInfo').style.display = 'none';
    }
    if (mode === 'document') {
        document.getElementById('documentUpload').classList.add('active');
        document.getElementById('transcriptText').value = '';
        updateCharCount();
    }
}

// Load transcripts from backend
async function loadRecentTranscripts() {
    try {
        const response = await fetch('/api/recent-transcripts?limit=20');
        const data = await response.json();
        if (data.success && data.transcripts && data.transcripts.length > 0) {
            transcriptsList = data.transcripts;
            const select = document.getElementById('transcriptSelect');
            let options = '<option value="">Choose a transcript...</option>';
            data.transcripts.forEach(t => {
                const date = t.created_at_formatted || new Date(t.timestamp).toLocaleDateString() || '';
                options += `<option value="${t.id}" data-full-text="${escapeHtml(t.full_text || t.text || '')}">${escapeHtml(t.name)} - ${escapeHtml(t.language_name)} (${date})</option>`;
            });
            select.innerHTML = options;
            showNotification(`Loaded ${data.transcripts.length} transcripts`, 'success');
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

function loadSelectedTranscript() {
    const select = document.getElementById('transcriptSelect');
    const selectedId = select.value;
    if (!selectedId) return;
    window.currentTranscriptId = Number(selectedId);
    localStorage.setItem('currentTranscriptId', String(selectedId));

    const transcript = transcriptsList.find(t => t.id == selectedId);
    if (transcript) {
        const textArea = document.getElementById('transcriptText');
        const fullText = transcript.full_text || transcript.text || '';
        textArea.value = fullText;
        updateCharCount();
        originalTextLength = fullText.length;
        const previewDiv = document.getElementById('transcriptPreview');
        previewDiv.innerHTML = `<i class="fas fa-check-circle" style="color: #7fd6a4;"></i> Loaded: ${escapeHtml(transcript.name)} (${transcript.word_count || fullText.split(/\s+/).length} words) - Language: ${escapeHtml(transcript.language_name)}`;
        setTimeout(() => { 
            if (previewDiv.innerHTML.includes('Loaded:')) {
                previewDiv.innerHTML = '';
            }
        }, 5000);
        showNotification(`Loaded: ${transcript.name}`, 'success');
    }
}

// Document upload handling
const docUploadArea = document.getElementById('documentUploadArea');
const docFile = document.getElementById('documentFile');
const docInfo = document.getElementById('documentInfo');

if (docUploadArea) {
    docUploadArea.addEventListener('click', () => docFile.click());
    docUploadArea.addEventListener('dragover', (e) => { 
        e.preventDefault(); 
        docUploadArea.classList.add('dragging');
    });
    docUploadArea.addEventListener('dragleave', () => { 
        docUploadArea.classList.remove('dragging');
    });
    docUploadArea.addEventListener('drop', (e) => { 
        e.preventDefault(); 
        docUploadArea.classList.remove('dragging');
        if (e.dataTransfer.files.length) handleDocumentSelection(e.dataTransfer.files[0]); 
    });
    docFile.addEventListener('change', (e) => { 
        if (e.target.files.length) handleDocumentSelection(e.target.files[0]); 
    });
}

function handleDocumentSelection(file) {
    const validExtensions = ['txt', 'doc', 'docx', 'pdf'];
    const fileExt = file.name.split('.').pop().toLowerCase();
    if (!validExtensions.includes(fileExt)) { 
        showNotification('Please upload a valid document file (TXT, DOCX, PDF)', 'error'); 
        return; 
    }
    if (file.size > 10 * 1024 * 1024) { 
        showNotification('File size must be less than 10MB', 'error'); 
        return; 
    }
    selectedDocument = file;
    docInfo.style.display = 'flex';
    docInfo.innerHTML = `<i class="fas fa-check-circle"></i><span>${escapeHtml(file.name)} (${(file.size / 1024).toFixed(2)} KB)</span>`;
    showNotification(`Document selected: ${file.name}`, 'success');
}

function updateCharCount() {
    const count = document.getElementById('transcriptText').value.length;
    document.getElementById('charCounter').textContent = `${count} characters`;
}

document.getElementById('transcriptText').addEventListener('input', updateCharCount);

function setSummaryType(type) {
    currentSummaryType = type;
    document.querySelectorAll('.type-card').forEach(c => c.classList.remove('active'));
    if (type === 'executive') document.getElementById('executiveType').classList.add('active');
    if (type === 'detailed') document.getElementById('detailedType').classList.add('active');
    if (type === 'bullet') document.getElementById('bulletType').classList.add('active');
}

function clearAll() {
    document.getElementById('transcriptText').value = '';
    document.getElementById('transcriptSelect').value = '';
    selectedDocument = null;
    docInfo.style.display = 'none';
    docFile.value = '';
    updateCharCount();
    originalTextLength = 0;
    document.getElementById('transcriptPreview').innerHTML = '';
    showNotification('Cleared all inputs', 'info');
}

// Generate Summary
async function generateSummary() {
    let text = '';

    if (currentInputMode === 'transcript' || currentInputMode === 'text') {
        text = document.getElementById('transcriptText').value.trim();
        if (!text) {
            showNotification('Please select a transcript or enter text to summarize', 'error');
            return;
        }
    } else if (currentInputMode === 'document') {
        if (!selectedDocument) {
            showNotification('Please upload a document first', 'error');
            return;
        }
        const button = document.getElementById('generateBtn');
        button.disabled = true;
        try {
            const documentText = await readDocumentText(selectedDocument);
            text = documentText.text;
            if (documentText.warning) showNotification(documentText.warning, 'info');
        } catch (error) {
            showNotification(error.message, 'error');
            return;
        } finally {
            button.disabled = false;
        }
    }

    const progressSection = document.getElementById('progressSection');
    const generateBtn = document.getElementById('generateBtn');
    progressSection.style.display = 'block';
    generateBtn.disabled = true;

    const length = document.getElementById('summaryLength').value;
    const includeKeyPoints = document.getElementById('includeKeyPoints').checked;

    try {
        let progress = 0;
        const interval = setInterval(() => {
            progress += 10;
            if (progress <= 90) updateProgress(progress, `Generating ${currentSummaryType} summary in ${selectedOutputLangName}...`);
        }, 300);

        const response = await fetch('/api/summarize', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                transcript: text,
                summary_type: currentSummaryType,
                length: length,
                include_key_points: includeKeyPoints,
                output_language: selectedOutputLang
            })
        });

        clearInterval(interval);
        const data = await response.json();

        if (data.success) {
            updateProgress(100, 'Complete!');
            setTimeout(() => {
                progressSection.style.display = 'none';
                displayFormattedSummary(data.summary, data.metadata);
                generateBtn.disabled = false;
                document.getElementById('languageInfoBar').style.display = 'flex';
                document.getElementById('inputLanguage').textContent = data.metadata?.detected_language || 'Auto-detected';
                document.getElementById('outputLanguage').textContent = selectedOutputLangName;
                document.getElementById('translationPanel').style.display = 'block';
            }, 500);
        } else {
            throw new Error(data.error || 'Generation failed');
        }
    } catch (error) {
        progressSection.style.display = 'none';
        showNotification(error.message, 'error');
        generateBtn.disabled = false;
    }
}

function updateProgress(percent, status) {
    document.getElementById('progressBar').style.width = `${percent}%`;
    document.getElementById('progressPercentage').textContent = `${percent}%`;
    document.getElementById('progressStatus').innerHTML = `<i class="fas fa-circle-notch fa-spin"></i><span>${status}</span>`;
}

function showCompression(percent) {
    const element = document.getElementById('compressionRatio');
    element.parentElement.hidden = percent === null;
    element.textContent = `${percent}%`;
}

function displayFormattedSummary(summary, metadata) {
    currentSummary = summary;
    const wordCount = metadata?.word_count || summary.split(/\s+/).length;
    document.getElementById('summaryWords').textContent = wordCount;
    document.getElementById('readTime').textContent = Math.ceil(wordCount / 200) + ' min';
    const originalWords = originalTextLength / 5;
    showCompression(originalWords > wordCount ? Math.round((1 - wordCount / originalWords) * 100) : null);
    document.getElementById('summaryTypeDisplay').textContent = currentSummaryType.charAt(0).toUpperCase() + currentSummaryType.slice(1);
    document.getElementById('resultsActions').style.display = 'flex';
    document.getElementById('summaryStats').style.display = 'flex';

    let html = '';
    if (currentSummaryType === 'executive') {
        html = formatExecutiveSummary(summary);
    } else if (currentSummaryType === 'detailed') {
        html = formatDetailedSummary(summary);
    } else {
        html = formatBulletSummary(summary);
    }
    document.getElementById('summaryContent').innerHTML = `<div class="fade-in">${html}</div>`;
    saveSummary(summary, wordCount);
}

function formatExecutiveSummary(summary) {
    const lines = summary.split('\n');
    let sections = { executive: [], decisions: [], actions: [], takeaways: [] };
    let currentSection = 'executive';
    lines.forEach(line => {
        line = line.trim();
        if (!line) return;
        if (line.includes('EXECUTIVE SUMMARY')) currentSection = 'executive';
        else if (line.includes('KEY DECISIONS')) currentSection = 'decisions';
        else if (line.includes('ACTION ITEMS')) currentSection = 'actions';
        else if (line.includes('KEY TAKEAWAYS')) currentSection = 'takeaways';
        else if (sections[currentSection]) sections[currentSection].push(line);
    });
    let html = '<div class="summary-executive">';
    if (sections.executive.length) {
        html += `<div class="summary-section-card executive"><div class="section-header"><i class="fas fa-briefcase"></i><h3>Executive Summary</h3></div><div class="section-content">${escapeHtml(sections.executive.join(' '))}</div></div>`;
    }
    if (sections.decisions.length) {
        const decisions = sections.decisions.filter(d => d.startsWith('-') || d.startsWith('•')).map(d => d.replace(/^[-•]\s*/, ''));
        if (decisions.length) {
            html += `<div class="summary-section-card decisions"><div class="section-header"><i class="fas fa-check-circle"></i><h3>Key Decisions</h3></div><ul class="bullet-list-enhanced">${decisions.map(d => `<li><i class="fas fa-circle"></i><span>${escapeHtml(d)}</span></li>`).join('')}</ul></div>`;
        } else {
            html += `<div class="summary-section-card decisions"><div class="section-header"><i class="fas fa-check-circle"></i><h3>Key Decisions</h3></div><div class="section-content">${escapeHtml(sections.decisions.join(' '))}</div></div>`;
        }
    }
    if (sections.actions.length) {
        const actions = sections.actions.filter(a => a.startsWith('-') || a.startsWith('•')).map(a => a.replace(/^[-•]\s*/, ''));
        if (actions.length) {
            html += `<div class="summary-section-card actions"><div class="section-header"><i class="fas fa-tasks"></i><h3>Action Items</h3></div><ul class="bullet-list-enhanced">${actions.map(a => `<li><i class="fas fa-circle"></i><span>${escapeHtml(a)}</span></li>`).join('')}</ul></div>`;
        } else {
            html += `<div class="summary-section-card actions"><div class="section-header"><i class="fas fa-tasks"></i><h3>Action Items</h3></div><div class="section-content">${escapeHtml(sections.actions.join(' '))}</div></div>`;
        }
    }
    if (sections.takeaways.length) {
        const takeaways = sections.takeaways.filter(t => t.startsWith('-') || t.startsWith('•')).map(t => t.replace(/^[-•]\s*/, ''));
        if (takeaways.length) {
            html += `<div class="summary-section-card takeaways"><div class="section-header"><i class="fas fa-lightbulb"></i><h3>Key Takeaways</h3></div><ul class="bullet-list-enhanced">${takeaways.map(t => `<li><i class="fas fa-star"></i><span>${escapeHtml(t)}</span></li>`).join('')}</ul></div>`;
        } else {
            html += `<div class="summary-section-card takeaways"><div class="section-header"><i class="fas fa-lightbulb"></i><h3>Key Takeaways</h3></div><div class="section-content">${escapeHtml(sections.takeaways.join(' '))}</div></div>`;
        }
    }
    html += '</div>';
    return html;
}

function formatDetailedSummary(summary) {
    const lines = summary.split('\n');
    let sections = { overview: [], points: [], conclusions: [], next: [] };
    let currentSection = 'overview';
    lines.forEach(line => {
        line = line.trim();
        if (!line) return;
        if (line.includes('OVERVIEW')) currentSection = 'overview';
        else if (line.includes('KEY POINTS')) currentSection = 'points';
        else if (line.includes('CONCLUSIONS')) currentSection = 'conclusions';
        else if (line.includes('NEXT STEPS')) currentSection = 'next';
        else if (sections[currentSection]) sections[currentSection].push(line);
    });
    let html = '<div class="summary-detailed">';
    if (sections.overview.length) {
        html += `<div class="detail-card"><div class="section-header"><i class="fas fa-book-open"></i><h3>Overview</h3></div><div class="section-content">${escapeHtml(sections.overview.join(' '))}</div></div>`;
    }
    if (sections.points.length) {
        const points = sections.points.filter(p => p.startsWith('-') || p.startsWith('•')).map(p => p.replace(/^[-•]\s*/, ''));
        if (points.length) {
            html += `<div class="detail-card"><div class="section-header"><i class="fas fa-search"></i><h3>Key Points Discussed</h3></div><ul class="bullet-list-enhanced">${points.map(p => `<li><i class="fas fa-circle"></i><span>${escapeHtml(p)}</span></li>`).join('')}</ul></div>`;
        } else {
            html += `<div class="detail-card"><div class="section-header"><i class="fas fa-search"></i><h3>Key Points Discussed</h3></div><div class="section-content">${escapeHtml(sections.points.join(' '))}</div></div>`;
        }
    }
    if (sections.conclusions.length) {
        const conclusions = sections.conclusions.filter(c => c.startsWith('-') || c.startsWith('•')).map(c => c.replace(/^[-•]\s*/, ''));
        if (conclusions.length) {
            html += `<div class="detail-card"><div class="section-header"><i class="fas fa-check-double"></i><h3>Conclusions</h3></div><ul class="bullet-list-enhanced">${conclusions.map(c => `<li><i class="fas fa-check"></i><span>${escapeHtml(c)}</span></li>`).join('')}</ul></div>`;
        } else {
            html += `<div class="detail-card"><div class="section-header"><i class="fas fa-check-double"></i><h3>Conclusions</h3></div><div class="section-content">${escapeHtml(sections.conclusions.join(' '))}</div></div>`;
        }
    }
    if (sections.next.length) {
        const steps = sections.next.filter(s => s.startsWith('-') || s.startsWith('•')).map(s => s.replace(/^[-•]\s*/, ''));
        if (steps.length) {
            html += `<div class="detail-card"><div class="section-header"><i class="fas fa-forward"></i><h3>Next Steps</h3></div><ul class="bullet-list-enhanced">${steps.map(s => `<li><i class="fas fa-arrow-right"></i><span>${escapeHtml(s)}</span></li>`).join('')}</ul></div>`;
        } else {
            html += `<div class="detail-card"><div class="section-header"><i class="fas fa-forward"></i><h3>Next Steps</h3></div><div class="section-content">${escapeHtml(sections.next.join(' '))}</div></div>`;
        }
    }
    html += '</div>';
    return html;
}

function formatBulletSummary(summary) {
    const lines = summary.split('\n');
    const bullets = lines.filter(l => l.trim() && (l.startsWith('•') || l.startsWith('-'))).map(l => l.replace(/^[•-]\s*/, ''));
    if (bullets.length === 0) {
        lines.forEach(line => { if (line.trim()) bullets.push(line.trim()); });
    }
    let html = '<div class="summary-bullet">';
    bullets.slice(0, 10).forEach(bullet => {
        html += `<div class="bullet-card"><i class="fas fa-circle"></i><p>${escapeHtml(bullet)}</p></div>`;
    });
    html += '</div>';
    return html;
}

function saveSummary(summary, wordCount) {
    const newSummary = {
        id: Date.now().toString(),
        title: `Summary ${summaries.length + 1}`,
        type: currentSummaryType,
        wordCount: wordCount,
        readTime: Math.ceil(wordCount / 200) + ' min',
        timestamp: new Date().toISOString(),
        content: summary,
        sourceLength: originalTextLength || 0,
        outputLang: selectedOutputLangName.substring(0, 2).toUpperCase(),
        customName: false
    };
    summaries.unshift(newSummary);
    localStorage.setItem('summaries', JSON.stringify(summaries));
    loadRecentSummariesList();
    updateStats();
}

function loadRecentSummariesList() {
    const list = document.getElementById('recentSummariesList');
    if (!summaries.length) {
        list.innerHTML = '<div class="empty-state"><i class="fas fa-file-alt"></i><p>No summaries yet. Generate your first summary!</p></div>';
        return;
    }
    list.innerHTML = summaries.slice(0, 10).map(s => `
        <div class="recent-item" onclick="loadSummary('${s.id}')">
            <div class="recent-icon"><i class="fas ${s.type === 'executive' ? 'fa-briefcase' : s.type === 'detailed' ? 'fa-list-ul' : 'fa-circle'}"></i></div>
            <div class="recent-details"><div class="recent-title">${escapeHtml(s.title)}</div><div class="recent-meta"><span><i class="fas fa-clock"></i> ${s.readTime}</span><span><i class="fas fa-font"></i> ${s.wordCount} words</span></div></div>
            <div class="type-badge">${s.type}</div>
            <div class="lang-badge">${s.outputLang || 'EN'}</div>
            <div class="recent-actions">
                <button class="icon-btn-small" onclick="renameSummary('${s.id}', event)" title="Rename"><i class="fas fa-edit"></i></button>
                <button class="icon-btn-small" onclick="downloadSummaryFile('${s.id}', 'txt', event)" title="Download TXT"><i class="fas fa-file-alt"></i></button>
                <button class="icon-btn-small delete-btn" onclick="deleteSummary('${s.id}', event)" title="Delete"><i class="fas fa-trash"></i></button>
            </div>
        </div>
    `).join('');
}

function loadSummary(id) {
    const s = summaries.find(s => s.id === id);
    if (!s) return;
    currentSummaryType = s.type;
    currentSummary = s.content;
    setSummaryType(s.type);
    document.getElementById('summaryWords').textContent = s.wordCount;
    document.getElementById('readTime').textContent = s.readTime;
    showCompression(null);
    document.getElementById('summaryTypeDisplay').textContent = s.type.charAt(0).toUpperCase() + s.type.slice(1);
    document.getElementById('resultsActions').style.display = 'flex';
    document.getElementById('summaryStats').style.display = 'flex';
    document.getElementById('languageInfoBar').style.display = 'flex';
    document.getElementById('translationPanel').style.display = 'block';
    document.getElementById('outputLanguage').textContent = s.outputLang || 'English';
    let html = '';
    if (s.type === 'executive') html = formatExecutiveSummary(s.content);
    else if (s.type === 'detailed') html = formatDetailedSummary(s.content);
    else html = formatBulletSummary(s.content);
    document.getElementById('summaryContent').innerHTML = `<div class="fade-in">${html}</div>`;
}

function renameSummary(id, event) {
    if (event) event.stopPropagation();
    const summary = summaries.find(s => s.id === id);
    if (!summary) return;
    const newName = prompt('Enter new name for summary:', summary.title);
    if (newName && newName.trim()) {
        summary.title = newName.trim();
        summary.customName = true;
        localStorage.setItem('summaries', JSON.stringify(summaries));
        loadRecentSummariesList();
        showNotification('Summary renamed successfully!', 'success');
    }
}

function deleteSummary(id, event) {
    if (event) event.stopPropagation();
    if (confirm('Are you sure you want to delete this summary?')) {
        summaries = summaries.filter(s => s.id !== id);
        localStorage.setItem('summaries', JSON.stringify(summaries));
        loadRecentSummariesList();
        updateStats();
        showNotification('Summary deleted successfully!', 'success');
        if (currentSummaryId === id) {
            document.getElementById('summaryContent').innerHTML = `<div class="summary-placeholder"><i class="fas fa-file-alt"></i><p>Your generated summary will appear here.</p></div>`;
            document.getElementById('resultsActions').style.display = 'none';
            document.getElementById('summaryStats').style.display = 'none';
            document.getElementById('languageInfoBar').style.display = 'none';
            document.getElementById('translationPanel').style.display = 'none';
            currentSummaryId = null;
        }
    }
}

function viewAllSummaries() {
    if (!summaries.length) { showNotification('No summaries to display', 'info'); return; }
    const modal = document.createElement('div');
    modal.className = 'modal';
    modal.innerHTML = `
        <div class="modal-content">
            <div class="modal-header"><h2><i class="fas fa-list"></i> All Summaries (${summaries.length})</h2><button class="close-modal" onclick="this.closest('.modal').remove()">&times;</button></div>
            <div>${summaries.map(s => `<div class="list-row" onclick="loadSummary('${s.id}'); this.closest('.modal').remove();"><div>${escapeHtml(s.title)}<small>${s.wordCount} words • ${s.readTime} • ${s.outputLang || 'EN'}</small></div></div>`).join('')}</div>
        </div>`;
    document.body.appendChild(modal);
}

function downloadSummaryFile(id, format, event) {
    if (event) event.stopPropagation();
    const summary = summaries.find(s => s.id === id);
    if (!summary) return;
    const fileName = `${summary.title.replace(/[^a-z0-9]/gi, '_').toLowerCase()}_${new Date(summary.timestamp).toISOString().slice(0, 10)}`;
    const blob = new Blob([summary.content], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${fileName}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    showNotification('Downloaded!', 'success');
}

// Translation with chunking
async function translateSummary() {
    if (!currentSummary) { showNotification('No summary to translate', 'error'); return; }
    const targetLang = document.getElementById('translateTargetLang').value;
    const resultDiv = document.getElementById('translationResult');
    resultDiv.style.display = 'block';
    resultDiv.innerHTML = '<div style="text-align: center;"><i class="fas fa-circle-notch fa-spin"></i> Translating...</div>';
    try {
        const response = await fetch('/api/translate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text: currentSummary, source_lang: 'auto', target_lang: targetLang })
        });
        const data = await response.json();
        if (!data.success) throw new Error(data.error || 'Translation failed');
        currentTranslationText = data.translation;
        const targetLangName = document.getElementById('translateTargetLang').options[document.getElementById('translateTargetLang').selectedIndex].text;
        resultDiv.innerHTML = `
            <div class="translation-result-header">
                <i class="fas fa-language"></i>
                <strong>Translation (${targetLangName})</strong>
            </div>
            <div class="translation-content">${escapeHtml(currentTranslationText)}</div>
        `;
        document.getElementById('translationTtsControls').style.display = 'flex';
        showNotification('Translation completed!', 'success');
    } catch (error) {
        resultDiv.innerHTML = '<div class="translation-result-header"><i class="fas fa-exclamation-circle"></i><strong>Translation Failed</strong></div><div class="translation-content">Please try again.</div>';
        showNotification('Translation failed', 'error');
    }
}

function copySummary() { if (currentSummary) { navigator.clipboard.writeText(currentSummary); showNotification('Copied!', 'success'); } }
function shareSummary() { if (currentSummary && navigator.share) navigator.share({ title: 'Summary', text: currentSummary }); else showNotification('Manual copy', 'info'); }
function downloadSummary(format) {
    if (!currentSummary) return;
    const name = `summary_${new Date().toISOString().slice(0, 10)}`;
    const page = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Summary</title></head>
        <body style="font: 12pt/1.6 Calibri, Arial, sans-serif"><h1>Summary</h1>
        <p>${escapeHtml(currentSummary).replace(/\n/g, '<br>')}</p></body></html>`;

    if (format === 'pdf') printPage(page);
    else if (format === 'doc') saveFile(`${name}.doc`, page, 'application/msword');
    else saveFile(`${name}.txt`, currentSummary);
}

function updateStats() {
    document.getElementById('totalSummaries').textContent = summaries.length;
}

document.addEventListener('DOMContentLoaded', () => {
    loadRecentTranscripts();
    loadRecentSummariesList();
    updateStats();
});
