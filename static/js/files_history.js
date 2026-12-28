// ========== FILES & HISTORY FUNCTIONALITY ==========

// DOM Elements
const filesList = document.getElementById('filesList');
const previewContent = document.getElementById('previewContent');
const searchInput = document.getElementById('searchInput');
const downloadBtn = document.getElementById('downloadBtn');
const deleteBtn = document.getElementById('deleteBtn');
const totalFiles = document.getElementById('totalFiles');
const audioCount = document.getElementById('audioCount');
const transcriptCount = document.getElementById('transcriptCount');
const totalHours = document.getElementById('totalHours');

// Data stores
let allFiles = [];
let filteredFiles = [];
let currentFilter = 'all';
let searchTerm = '';
let selectedFile = null;

// Load everything the user has saved
async function loadAllFiles() {
    let data;
    try {
        data = await callApi('/api/history');
    } catch (error) {
        showNotification(`Could not load files: ${error.message}`, 'error');
        return false;
    }

    const tasksByDay = {};
    data.tasks.forEach(t => {
        const day = new Date(t.created_at).toDateString();
        (tasksByDay[day] = tasksByDay[day] || []).push(t);
    });

    allFiles = [
        ...data.transcripts.map(t => ({
            id: `transcript_${t.id}`,
            name: t.title,
            type: 'transcript',
            size: t.file_size,
            timestamp: t.created_at,
            data: t,
            icon: 'fa-file-alt',
        })),
        ...data.summaries.map(s => ({
            id: `summary_${s.id}`,
            name: s.title,
            type: 'summary',
            size: new Blob([s.content]).size,
            timestamp: s.created_at,
            data: s,
            icon: 'fa-compress-alt',
        })),
        ...Object.entries(tasksByDay).map(([day, tasks]) => ({
            id: `tasks_${day}`,
            name: `Tasks - ${new Date(day).toLocaleDateString()}`,
            type: 'task',
            size: new Blob([JSON.stringify(tasks)]).size,
            timestamp: tasks[0].created_at,
            data: tasks,
            icon: 'fa-tasks',
        }))
    ].sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));

    updateStats();
    filterFiles();
    return true;
}

// Call the server; throws an error with a readable message on failure
async function callApi(url, method = 'GET', body = null) {
    const response = await fetch(url, {
        method,
        headers: body ? { 'Content-Type': 'application/json' } : {},
        body: body ? JSON.stringify(body) : undefined
    });
    const data = await response.json().catch(() => ({}));
    if (!data.success) throw new Error(data.error || `server error ${response.status}`);
    return data;
}

// Update statistics
function updateStats() {
    const transcripts = allFiles.filter(f => f.type === 'transcript');
    const seconds = transcripts.reduce((sum, f) => sum + f.data.duration, 0);

    totalFiles.textContent = allFiles.length;
    audioCount.textContent = transcripts.filter(f => f.data.has_audio).length;
    transcriptCount.textContent = transcripts.length;
    totalHours.textContent = Math.round(seconds / 3600 * 10) / 10;
}

// Filter files by type and search
function filterFiles() {
    filteredFiles = allFiles.filter(file => {
        // Type filter
        if (currentFilter === 'audio') {
            // Audio is stored with its transcript
            if (!file.data.has_audio) return false;
        } else if (currentFilter !== 'all' && file.type !== currentFilter) {
            return false;
        }

        // Search filter
        if (searchTerm) {
            const nameMatch = file.name.toLowerCase().includes(searchTerm.toLowerCase());
            return nameMatch;
        }

        return true;
    });

    renderFiles();
}

// Filter by type
function filterByType(type) {
    currentFilter = type;

    // Update active filter
    document.querySelectorAll('.type-filter').forEach(filter => {
        filter.classList.remove('active');
    });
    document.getElementById(`filter${type.charAt(0).toUpperCase() + type.slice(1)}`).classList.add('active');

    filterFiles();
}

// Search input handler
searchInput.addEventListener('input', (e) => {
    searchTerm = e.target.value;
    filterFiles();
});

// Render files list
function renderFiles() {
    if (!filesList) return;

    if (filteredFiles.length === 0) {
        filesList.innerHTML = `
            <div class="empty-state">
                <i class="fas fa-folder-open"></i>
                <p>No files found matching your criteria.</p>
                <button class="empty-btn" onclick="location.href='/upload-transcribe'">
                    <i class="fas fa-upload"></i> Upload Audio
                </button>
            </div>
        `;
        return;
    }

    filesList.innerHTML = filteredFiles.map(file => `
        <div class="file-item ${selectedFile?.id === file.id ? 'selected' : ''}" onclick="selectFile('${escapeHtml(file.id)}', this)">
                            <div class="recent-icon">
                    <i class="fas ${file.icon}"></i>
                </div>
                <div class="file-text">
                    <div class="file-name">
                        ${escapeHtml(file.name)}
                        <span class="file-type">${escapeHtml(file.type)}</span>
                    </div>
                    <div class="file-meta">
                        <span><i class="fas fa-clock"></i> ${formatDate(file.timestamp)}</span>
                        ${file.size ? `<span><i class="fas fa-file"></i> ${formatSize(file.size)}</span>` : ''}
                        ${file.type === 'task' ? `<span><i class="fas fa-list-check"></i> ${file.data.length} tasks</span>` : ''}
                        ${file.type === 'transcript' ? `<span><i class="fas fa-users"></i> ${file.data.segment_count} segments</span>` : ''}
                    </div>
                </div>
                <div class="file-actions">
                    <button class="file-action-btn download" onclick="downloadFile('${escapeHtml(file.id)}', event)" title="Download">
                        <i class="fas fa-download"></i>
                    </button>
                    ${file.type === 'task' ? '' : `<button class="file-action-btn" onclick="renameFile('${escapeHtml(file.id)}', event)" title="Rename">
                        <i class="fas fa-edit"></i>
                    </button>`}
                    <button class="file-action-btn delete" onclick="deleteFile('${escapeHtml(file.id)}', event)" title="Delete">
                        <i class="fas fa-trash"></i>
                    </button>
                </div>
        </div>
    `).join('');
}

// Select file
async function selectFile(id, element) {
    selectedFile = filteredFiles.find(f => f.id === id);
    if (!selectedFile) return;

    // Update UI
    document.querySelectorAll('.file-item').forEach(item => {
        item.classList.remove('selected');
    });
    element.classList.add('selected');

    // Enable buttons
    downloadBtn.disabled = false;
    deleteBtn.disabled = false;

    // The list leaves out transcript text, so fetch it on first use
    const file = selectedFile;
    if (file.type === 'transcript') {
        previewContent.innerHTML = '<div class="preview-placeholder"><p>Loading...</p></div>';
        try {
            await loadTranscriptText(file);
        } catch (error) {
            if (selectedFile === file) {
                previewContent.innerHTML = `<div class="preview-placeholder"><p>Could not load this file: ${escapeHtml(error.message)}</p></div>`;
            }
            return;
        }
    }

    if (selectedFile === file) renderPreview();
}

// Add the full transcript to a file entry
async function loadTranscriptText(file) {
    if (file.full) return;
    file.full = (await callApi(`/api/transcripts/${file.data.id}`)).transcript;
}

// Transcript segments, using the names given on the Speaker page
function getSegments(file) {
    const names = file.full.speaker_mapping;
    return (file.full.full_data?.segments || []).map(s => ({
        ...s,
        speaker: names[s.speaker] || s.speaker
    }));
}

// Format seconds as 1h 2m 3s
function formatDuration(seconds) {
    const total = Math.round(seconds);
    const h = Math.floor(total / 3600);
    const m = Math.floor(total % 3600 / 60);
    return [h && `${h}h`, m && `${m}m`, `${total % 60}s`].filter(Boolean).join(' ');
}

// Render preview based on file type
function renderPreview() {
    if (!selectedFile) return;

    const file = selectedFile;
    let previewHtml = '';

    switch(file.type) {
        case 'transcript':
            previewHtml = renderTranscriptPreview(file);
            break;
        case 'summary':
            previewHtml = renderSummaryPreview(file);
            break;
        case 'task':
            previewHtml = renderTaskPreview(file);
            break;
    }

    previewContent.innerHTML = previewHtml;
}

// Render transcript preview
function renderTranscriptPreview(file) {
    const segments = getSegments(file);

    return `
        <div class="preview-card">
            <div class="preview-title">
                <i class="fas fa-file-alt" style="color: #ff7d3f;"></i>
                ${escapeHtml(file.name)}
            </div>

            <div class="preview-meta-grid">
                <div class="preview-meta-item">
                    <div class="meta-label">Created</div>
                    <div class="meta-value">${new Date(file.timestamp).toLocaleString()}</div>
                </div>
                <div class="preview-meta-item">
                    <div class="meta-label">Duration</div>
                    <div class="meta-value">${formatDuration(file.data.duration)}</div>
                </div>
                <div class="preview-meta-item">
                    <div class="meta-label">Speakers</div>
                    <div class="meta-value">${file.data.speaker_count}</div>
                </div>
                <div class="preview-meta-item">
                    <div class="meta-label">Words</div>
                    <div class="meta-value">${file.data.word_count}</div>
                </div>
            </div>

            ${file.data.has_audio ? `<audio controls preload="none" src="/api/transcripts/${file.data.id}/audio" style="width: 100%; margin-bottom: 16px;"></audio>` : ''}
            <div class="preview-segments">
                ${segments.slice(0, 5).map(s => `
                    <div class="segment-item">
                        <div class="segment-speaker">
                            <i class="fas fa-user-circle"></i>
                            ${escapeHtml(s.speaker || 'Unknown')}
                        </div>
                        <div class="segment-text">${escapeHtml(s.text || '')}</div>
                    </div>
                `).join('')}
                ${segments.length > 5 ? `
                    <div style="text-align: center; padding: 16px; color: var(--muted);">
                        <i class="fas fa-ellipsis-h"></i> ${segments.length - 5} more segments
                    </div>
                ` : ''}
            </div>
        </div>
    `;
}

// Render summary preview
function renderSummaryPreview(file) {
    const data = file.data;

    return `
        <div class="preview-card">
            <div class="preview-title">
                <i class="fas fa-compress-alt" style="color: #7fd6a4;"></i>
                ${escapeHtml(file.name)}
            </div>

            <div class="preview-meta-grid">
                <div class="preview-meta-item">
                    <div class="meta-label">Created</div>
                    <div class="meta-value">${new Date(file.timestamp).toLocaleString()}</div>
                </div>
                <div class="preview-meta-item">
                    <div class="meta-label">Type</div>
                    <div class="meta-value">${escapeHtml(data.type || 'Summary')}</div>
                </div>
                <div class="preview-meta-item">
                    <div class="meta-label">Words</div>
                    <div class="meta-value">${data.word_count}</div>
                </div>
                <div class="preview-meta-item">
                    <div class="meta-label">Read Time</div>
                    <div class="meta-value">${Math.max(1, Math.round(data.word_count / 200))} min</div>
                </div>
            </div>

            <div class="quote">
                <div class="long-text">
                    ${escapeHtml(data.content || 'No content available')}
                </div>
            </div>
        </div>
    `;
}

// Render task preview
function renderTaskPreview(file) {
    const tasks = file.data || [];
    const pending = tasks.filter(t => t.status !== 'completed').length;
    const completed = tasks.filter(t => t.status === 'completed').length;

    return `
        <div class="preview-card">
            <div class="preview-title">
                <i class="fas fa-tasks" style="color: #f0c068;"></i>
                ${escapeHtml(file.name)}
            </div>

            <div class="preview-meta-grid">
                <div class="preview-meta-item">
                    <div class="meta-label">Total Tasks</div>
                    <div class="meta-value">${tasks.length}</div>
                </div>
                <div class="preview-meta-item">
                    <div class="meta-label">Pending</div>
                    <div class="meta-value" style="color: var(--warn);">${pending}</div>
                </div>
                <div class="preview-meta-item">
                    <div class="meta-label">Completed</div>
                    <div class="meta-value" style="color: var(--good);">${completed}</div>
                </div>
                <div class="preview-meta-item">
                    <div class="meta-label">Completion</div>
                    <div class="meta-value">${tasks.length ? Math.round((completed/tasks.length)*100) : 0}%</div>
                </div>
            </div>

            ${tasks.slice(0, 5).map(t => `
                <div class="list-row">
                    <div>${escapeHtml(t.title)}<small>${escapeHtml(t.assignee || 'Unassigned')} · ${t.deadline ? new Date(t.deadline).toLocaleDateString() : 'No deadline'}</small></div>
                    <span class="type-badge">${t.status === 'completed' ? 'Done' : 'Open'}</span>
                </div>
            `).join('')}
            ${tasks.length > 5 ? `<p class="note">${tasks.length - 5} more tasks</p>` : ''}
        </div>
    `;
}

// Download file
async function downloadFile(id, event) {
    if (event) event.stopPropagation();

    const file = allFiles.find(f => f.id === id);
    if (!file) return;

    let content = '';
    let filename = file.name.replace(/[^\p{L}\p{M}\p{N}]/gu, '_').toLowerCase();

    switch(file.type) {
        case 'transcript':
            try {
                await loadTranscriptText(file);
            } catch (error) {
                showNotification(`Download failed: ${error.message}`, 'error');
                return;
            }
            content = getSegments(file)
                .map(s => s.speaker ? `${s.speaker}: ${s.text || ''}` : s.text || '')
                .join('\n\n');
            filename += '.txt';
            break;
        case 'summary':
            content = file.data.content;
            filename += '.txt';
            break;
        case 'task':
            content = JSON.stringify(file.data, null, 2);
            filename += '.json';
            break;
    }

    const blob = new Blob([content], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    showNotification(`Downloaded ${file.name}`, 'success');
}

// Delete file
async function deleteFile(id, event) {
    if (event) event.stopPropagation();

    const file = allFiles.find(f => f.id === id);
    if (!file) return;

    const what = file.type === 'task'
        ? `all ${file.data.length} tasks in "${file.name}"`
        : `"${file.name}"${file.data.has_audio ? ' and its audio' : ''}`;
    if (!confirm(`Permanently delete ${what}? This cannot be undone.`)) return;

    try {
        if (file.type === 'task') {
            for (const task of file.data) {
                await callApi(`/api/tasks/${task.id}`, 'DELETE');
            }
        } else {
            await callApi(apiUrl(file), 'DELETE');
        }
        showNotification('File deleted successfully', 'success');
    } catch (error) {
        showNotification(`Delete failed: ${error.message}`, 'error');
    }

    await reloadFiles();
}

// Server address of a transcript or summary
function apiUrl(file) {
    return file.type === 'transcript'
        ? `/api/transcripts/${file.data.id}`
        : `/api/summaries/${file.data.id}`;
}

// Reload the list and clear the preview
async function reloadFiles() {
    selectedFile = null;
    downloadBtn.disabled = true;
    deleteBtn.disabled = true;
    previewContent.innerHTML = `
        <div class="preview-placeholder">
            <i class="fas fa-file-circle-plus"></i>
            <p>Select a file to preview its contents</p>
        </div>
    `;
    return loadAllFiles();
}

// Rename file
function renameFile(id, event) {
    if (event) event.stopPropagation();

    const file = allFiles.find(f => f.id === id);
    if (!file) return;

    const modal = document.createElement('div');
    modal.className = 'modal';
    modal.id = 'renameModal';

    modal.innerHTML = `
        <div class="modal-content">
            <div class="modal-header">
                <h3><i class="fas fa-edit"></i> Rename File</h3>
                <button class="close-modal" onclick="closeModal('renameModal')">&times;</button>
            </div>
            <div class="modal-field">
                <label>New Name</label>
                <input type="text" id="newFileName" value="${escapeHtml(file.name)}" placeholder="Enter new name...">
            </div>
            <div class="modal-actions">
                <button class="modal-btn primary" onclick="saveNewName('${escapeHtml(id)}')">Save</button>
                <button class="modal-btn secondary" onclick="closeModal('renameModal')">Cancel</button>
            </div>
        </div>
    `;

    document.body.appendChild(modal);
}

// Save new name
async function saveNewName(id) {
    const newName = document.getElementById('newFileName')?.value.trim();
    if (!newName) {
        showNotification('Please enter a name', 'error');
        return;
    }

    const file = allFiles.find(f => f.id === id);
    if (!file) return;

    try {
        await callApi(apiUrl(file), 'PUT', { title: newName });
    } catch (error) {
        showNotification(`Rename failed: ${error.message}`, 'error');
        return;
    }

    file.name = newName;
    renderFiles();
    if (selectedFile?.id === id && (file.type !== 'transcript' || file.full)) {
        renderPreview();
    }

    closeModal('renameModal');
    showNotification('File renamed successfully', 'success');
}

// Download current file
function downloadCurrentFile() {
    if (selectedFile) {
        downloadFile(selectedFile.id);
    }
}

// Delete current file
function deleteCurrentFile() {
    if (selectedFile) {
        deleteFile(selectedFile.id);
    }
}

// Refresh files
async function refreshFiles() {
    if (await reloadFiles()) showNotification('Files refreshed', 'success');
}

// Format date
function formatDate(timestamp) {
    try {
        const date = new Date(timestamp);
        const now = new Date();
        const midnight = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
        const diffDays = Math.round((midnight(now) - midnight(date)) / (1000 * 60 * 60 * 24));

        if (diffDays === 0) return 'Today';
        if (diffDays === 1) return 'Yesterday';
        if (diffDays < 7) return `${diffDays} days ago`;
        return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    } catch (e) {
        return 'Unknown date';
    }
}

// Format file size
function formatSize(bytes) {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

// Close modal
function closeModal(modalId) {
    const modal = document.getElementById(modalId);
    if (modal) modal.remove();
}

// Initialize
document.addEventListener('DOMContentLoaded', () => {
    loadAllFiles();

    // The dashboard links here with ?type=transcripts
    if (new URLSearchParams(window.location.search).get('type') === 'transcripts') {
        filterByType('transcript');
    }

});
