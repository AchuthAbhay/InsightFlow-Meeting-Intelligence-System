// ========== GLOBAL VARIABLES ==========
let tasks = [];
let transcripts = [];
let currentFilter = 'all';
let currentTab = 'transcript';
let selectedTranscriptId = null;
let selectedPriority = 'medium';
let selectedOutputLang = 'en';

// ========== LOAD DATA ==========
async function loadTasks() {
    try {
        const response = await fetch('/api/tasks');
        const data = await response.json();
        if (data.success) {
            tasks = data.tasks;
            renderTasks();
            updateStats();
        }
    } catch (error) {
        console.error('Error loading tasks:', error);
    }
}

async function loadTranscripts() {
    try {
        const response = await fetch('/api/recent-transcripts?limit=20');
        const data = await response.json();
        if (data.success && data.transcripts) {
            transcripts = data.transcripts;
            const select = document.getElementById('transcriptSelect');
            let options = '<option value="">Choose a transcript...</option>';
            transcripts.forEach(t => {
                const preview = t.text ? t.text.substring(0, 100) : '';
                options += `<option value="${t.id}" data-full-text="${escapeHtml(t.full_text || t.text || '')}" data-preview="${escapeHtml(preview)}">${escapeHtml(t.name)} - ${escapeHtml(t.language_name)} (${t.created_at_formatted || 'Unknown date'})</option>`;
            });
            select.innerHTML = options;
        }
    } catch (error) {
        console.error('Error loading transcripts:', error);
    }
}

function loadSelectedTranscript() {
    const select = document.getElementById('transcriptSelect');
    const selectedId = select.value;
    const selectedOption = select.options[select.selectedIndex];
    const fullText = selectedOption?.dataset?.fullText || '';

    if (!selectedId) return;

    selectedTranscriptId = parseInt(selectedId);
    const textArea = document.getElementById('transcriptText');
    textArea.value = fullText;
    updateCharCount();

    const previewDiv = document.getElementById('transcriptPreview');
    previewDiv.innerHTML = `<i class="fas fa-check-circle" style="color: #7fd6a4;"></i> Loaded: ${escapeHtml(selectedOption.text.substring(0, 50))}...`;
    setTimeout(() => { previewDiv.innerHTML = ''; }, 3000);
}

function switchTab(tab) {
    currentTab = tab;
    document.querySelectorAll('.input-tab').forEach(t => t.classList.remove('active'));
    if (tab === 'transcript') {
        document.querySelector('.input-tab:first-child').classList.add('active');
        document.getElementById('transcriptSelector').classList.add('active');
        document.getElementById('textAreaContainer').classList.remove('active');
    } else {
        document.querySelector('.input-tab:last-child').classList.add('active');
        document.getElementById('textAreaContainer').classList.add('active');
        document.getElementById('transcriptSelector').classList.remove('active');
    }
}

function updateCharCount() {
    const count = document.getElementById('transcriptText').value.length;
    document.getElementById('charCounter').textContent = `${count} characters`;
}

document.getElementById('transcriptText').addEventListener('input', updateCharCount);
document.getElementById('outputLanguageSelect').addEventListener('change', (e) => {
    selectedOutputLang = e.target.value;
    showNotification(`Output language set to ${e.target.options[e.target.selectedIndex].text}`, 'success');
});

function clearInput() {
    document.getElementById('transcriptText').value = '';
    document.getElementById('transcriptSelect').value = '';
    document.getElementById('transcriptPreview').innerHTML = '';
    updateCharCount();
    selectedTranscriptId = null;
}

// ========== EXTRACT TASKS ==========
async function extractTasks() {
    let text = '';

    if (currentTab === 'transcript') {
        text = document.getElementById('transcriptText').value.trim();
        if (!text) {
            showNotification('Please select a transcript first', 'error');
            return;
        }
    } else {
        text = document.getElementById('transcriptText').value.trim();
        if (!text) {
            showNotification('Please enter some text', 'error');
            return;
        }
    }

    const progressSection = document.getElementById('progressSection');
    const extractBtn = document.getElementById('extractBtn');
    progressSection.style.display = 'block';
    extractBtn.disabled = true;

    try {
        let progress = 0;
        const interval = setInterval(() => {
            progress += 10;
            if (progress <= 90) updateProgress(progress, `Extracting tasks in ${document.getElementById('outputLanguageSelect').options[document.getElementById('outputLanguageSelect').selectedIndex].text}...`);
        }, 300);

        const response = await fetch('/api/extract-action-items', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ 
                transcript: text,
                transcript_id: selectedTranscriptId,
                output_language: selectedOutputLang
            })
        });

        clearInterval(interval);
        const data = await response.json();

        if (data.success) {
            updateProgress(100, 'Complete!');
            setTimeout(() => {
                progressSection.style.display = 'none';
                if (data.items && data.items.length > 0) {
                    showNotification(`Extracted ${data.items.length} tasks successfully!`, 'success');
                } else {
                    showNotification('No tasks found in the text. Try with different text.', 'info');
                }
                loadTasks();
                extractBtn.disabled = false;
            }, 500);
        } else {
            throw new Error(data.error || 'Extraction failed');
        }
    } catch (error) {
        progressSection.style.display = 'none';
        showNotification(error.message, 'error');
        extractBtn.disabled = false;
    }
}

function updateProgress(percent, status) {
    document.getElementById('progressBar').style.width = `${percent}%`;
    document.getElementById('progressPercentage').textContent = `${percent}%`;
    document.getElementById('progressStatus').innerHTML = `<i class="fas fa-circle-notch fa-spin"></i><span>${status}</span>`;
}

// ========== TASK CRUD ==========
async function toggleTask(id) {
    const task = tasks.find(t => t.id === id);
    if (!task) return;

    const newStatus = task.status === 'completed' ? 'pending' : 'completed';

    try {
        const response = await fetch(`/api/tasks/${id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: newStatus })
        });
        const data = await response.json();
        if (data.success) {
            await loadTasks();
            showNotification(task.status === 'completed' ? 'Task reopened' : 'Task completed!', 'success');
        }
    } catch (error) {
        showNotification('Failed to update task', 'error');
    }
}

async function deleteTask(id) {
    if (!confirm('Delete this task?')) return;
    try {
        const response = await fetch(`/api/tasks/${id}`, { method: 'DELETE' });
        const data = await response.json();
        if (data.success) {
            await loadTasks();
            showNotification('Task deleted!', 'success');
        }
    } catch (error) {
        showNotification('Failed to delete task', 'error');
    }
}

function editTask(id) {
    const task = tasks.find(t => t.id === id);
    if (!task) return;

    const modal = document.createElement('div');
    modal.className = 'modal';
    modal.innerHTML = `
        <div class="modal-content">
            <div class="modal-header"><h3><i class="fas fa-edit"></i> Edit Task</h3><button class="close-modal" onclick="this.closest('.modal').remove()">&times;</button></div>
            <div class="modal-field"><label>Task Description</label><textarea id="editTitle">${escapeHtml(task.title)}</textarea></div>
            <div class="modal-field"><label>Assignee</label><input type="text" id="editAssignee" value="${escapeHtml(task.assignee || '')}"></div>
            <div class="modal-field"><label>Due Date</label><input type="date" id="editDeadline" value="${task.deadline ? task.deadline.split('T')[0] : ''}"></div>
            <div class="modal-field"><label>Priority</label><select id="editPriority"><option value="high" ${task.priority === 'high' ? 'selected' : ''}>High</option><option value="medium" ${task.priority === 'medium' ? 'selected' : ''}>Medium</option><option value="low" ${task.priority === 'low' ? 'selected' : ''}>Low</option></select></div>
            <div class="modal-actions"><button class="modal-btn primary" onclick="saveTaskEdit('${task.id}')">Save</button><button class="modal-btn secondary" onclick="this.closest('.modal').remove()">Cancel</button></div>
        </div>`;
    document.body.appendChild(modal);
}

async function saveTaskEdit(id) {
    const title = document.getElementById('editTitle')?.value.trim();
    if (!title) { showNotification('Please enter a task title', 'error'); return; }

    try {
        const response = await fetch(`/api/tasks/${id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                title: title,
                assignee: document.getElementById('editAssignee')?.value || 'Unassigned',
                deadline: document.getElementById('editDeadline')?.value,
                priority: document.getElementById('editPriority')?.value
            })
        });
        const data = await response.json();
        if (data.success) {
            await loadTasks();
            document.querySelector('.modal')?.remove();
            showNotification('Task updated!', 'success');
        }
    } catch (error) {
        showNotification('Failed to update task', 'error');
    }
}

// ========== ADD MANUAL TASK ==========
function openAddTaskModal() {
    const modal = document.createElement('div');
    modal.className = 'modal';
    modal.innerHTML = `
        <div class="modal-content">
            <div class="modal-header"><h3><i class="fas fa-plus-circle"></i> Add Manual Task</h3><button class="close-modal" onclick="this.closest('.modal').remove()">&times;</button></div>
            <div class="modal-field"><label>Task Description *</label><textarea id="taskTitle" placeholder="Enter task description..."></textarea></div>
            <div class="modal-field"><label>Assignee</label><input type="text" id="taskAssignee" placeholder="Who should do this?" value="Me"></div>
            <div class="modal-field"><label>Due Date</label><input type="date" id="taskDeadline" value="${localDate(new Date(Date.now() + 86400000))}"></div>
            <div class="modal-field"><label>Priority</label><div class="priority-selector"><div class="priority-option high" onclick="selectPriority('high')">High</div><div class="priority-option medium selected" onclick="selectPriority('medium')">Medium</div><div class="priority-option low" onclick="selectPriority('low')">Low</div></div></div>
            <div class="modal-actions"><button class="modal-btn primary" onclick="saveManualTask()">Add Task</button><button class="modal-btn secondary" onclick="this.closest('.modal').remove()">Cancel</button></div>
        </div>`;
    document.body.appendChild(modal);
    selectedPriority = 'medium';
}

function selectPriority(priority) {
    selectedPriority = priority;
    document.querySelectorAll('.priority-option').forEach(opt => opt.classList.remove('selected'));
    document.querySelector(`.priority-option.${priority}`).classList.add('selected');
}

async function saveManualTask() {
    const title = document.getElementById('taskTitle')?.value.trim();
    if (!title) { showNotification('Please enter a task description', 'error'); return; }

    try {
        const response = await fetch('/api/tasks', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                title: title,
                assignee: document.getElementById('taskAssignee')?.value || 'Unassigned',
                deadline: document.getElementById('taskDeadline')?.value,
                priority: selectedPriority
            })
        });
        const data = await response.json();
        if (data.success) {
            document.querySelector('.modal')?.remove();
            await loadTasks();
            showNotification('Task added!', 'success');
        }
    } catch (error) {
        showNotification('Failed to add task', 'error');
    }
}

// ========== UI RENDERING ==========
function renderTasks() {
    const container = document.getElementById('tasksList');
    const tasksCount = document.getElementById('tasksCount');

    let filteredTasks = tasks;
    if (currentFilter !== 'all') {
        filteredTasks = tasks.filter(t => t.priority === currentFilter);
    }

    filteredTasks.sort((a, b) => {
        if (a.status !== b.status) return a.status === 'completed' ? 1 : -1;
        const priorityOrder = { high: 0, medium: 1, low: 2 };
        return priorityOrder[a.priority] - priorityOrder[b.priority];
    });

    tasksCount.textContent = `${filteredTasks.length} task${filteredTasks.length !== 1 ? 's' : ''}`;

    if (filteredTasks.length === 0) {
        container.innerHTML = `<div class="empty-state"><i class="fas fa-tasks"></i><p>No ${currentFilter !== 'all' ? currentFilter + ' priority ' : ''}tasks found.</p><button class="empty-btn" onclick="openAddTaskModal()"><i class="fas fa-plus"></i> Add Task</button></div>`;
        return;
    }

    container.innerHTML = filteredTasks.map(task => {
        const late = isOverdue(task);
        const deadlineDisplay = task.deadline ? new Date(task.deadline).toLocaleDateString() : 'No deadline';

        return `
        <div class="task-item ${task.status === 'completed' ? 'completed' : ''}">
            <div class="priority-indicator priority-${escapeHtml(task.priority)}"></div>
            <div class="task-header">
                <span class="task-title">${escapeHtml(task.title)}</span>
                <span class="assignee-badge"><i class="fas fa-user"></i> ${escapeHtml(task.assignee || 'Unassigned')}</span>
            </div>
            <div class="task-meta">
                <span class="meta-item"><i class="fas fa-calendar"></i> <span class="${late ? 'deadline' : ''}">${deadlineDisplay}${late ? ' Overdue' : ''}</span></span>
                <span class="meta-item"><i class="fas fa-flag"></i> <span style="color: ${task.priority === 'high' ? 'var(--bad)' : task.priority === 'medium' ? 'var(--warn)' : 'var(--good)'}">${escapeHtml(task.priority.toUpperCase())}</span></span>
            </div>
            <div class="task-actions">
                <button class="task-btn" onclick="toggleTask(${task.id})" title="${task.status === 'completed' ? 'Undo' : 'Complete'}"><i class="fas ${task.status === 'completed' ? 'fa-undo' : 'fa-check'}"></i></button>
                <button class="task-btn" onclick="editTask(${task.id})" title="Edit"><i class="fas fa-edit"></i></button>
                <button class="task-btn delete-btn" onclick="deleteTask(${task.id})" title="Delete"><i class="fas fa-trash"></i></button>
            </div>
        </div>`;
    }).join('');
}

/** A task is late from the day after its deadline. */
function isOverdue(task) {
    return task.status !== 'completed' && Boolean(task.deadline) && localDate(new Date(task.deadline)) < localDate(new Date());
}

function updateStats() {
    const total = tasks.length;
    const pending = tasks.filter(t => t.status !== 'completed').length;
    const completed = tasks.filter(t => t.status === 'completed').length;
    const overdue = tasks.filter(t => isOverdue(t)).length;

    document.getElementById('totalTasks').textContent = total;
    document.getElementById('pendingTasks').textContent = pending;
    document.getElementById('completedTasks').textContent = completed;
    document.getElementById('overdueTasks').textContent = overdue;
}

function filterTasks(priority) {
    currentFilter = priority;
    document.querySelectorAll('.filter-chip').forEach(c => c.classList.remove('active'));
    if (priority === 'all') document.querySelector('.filter-chip:first-child').classList.add('active');
    else if (priority === 'high') document.querySelector('.filter-chip:nth-child(2)').classList.add('active');
    else if (priority === 'medium') document.querySelector('.filter-chip:nth-child(3)').classList.add('active');
    else if (priority === 'low') document.querySelector('.filter-chip:nth-child(4)').classList.add('active');
    document.getElementById('activeFilter').textContent = priority === 'all' ? 'All' : priority.charAt(0).toUpperCase() + priority.slice(1);
    renderTasks();
}

function viewAllTasks() {
    if (tasks.length === 0) { showNotification('No tasks to display', 'info'); return; }
    const modal = document.createElement('div');
    modal.className = 'modal';
    modal.innerHTML = `
        <div class="modal-content large">
            <div class="modal-header"><h3><i class="fas fa-tasks"></i> All Tasks (${tasks.length})</h3><button class="close-modal" onclick="this.closest('.modal').remove()">&times;</button></div>
            ${tasks.map(task => `<div class="list-row"><div>${escapeHtml(task.title)}<small>${escapeHtml(task.assignee || 'Unassigned')} · ${task.deadline ? new Date(task.deadline).toLocaleDateString() : 'No deadline'}</small></div><span class="type-badge">${task.status === 'completed' ? 'Done' : 'Open'}</span></div>`).join('')}
        </div>`;
    document.body.appendChild(modal);
}

async function exportTasks() {
    if (tasks.length === 0) { showNotification('No tasks to export', 'error'); return; }
    try {
        const response = await fetch('/api/tasks/export');
        const blob = await response.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `tasks_${new Date().toISOString().slice(0,10)}.csv`;
        a.click();
        URL.revokeObjectURL(url);
        showNotification('Tasks exported!', 'success');
    } catch (error) {
        showNotification('Export failed', 'error');
    }
}

async function clearAllTasks() {
    if (tasks.length === 0) { showNotification('No tasks to clear', 'info'); return; }
    if (!confirm(`Delete all ${tasks.length} tasks?`)) return;
    try {
        const response = await fetch('/api/tasks/bulk-delete', { method: 'DELETE' });
        const data = await response.json();
        if (data.success) {
            await loadTasks();
            showNotification('All tasks cleared!', 'success');
        }
    } catch (error) {
        showNotification('Failed to clear tasks', 'error');
    }
}

// Initialize
document.addEventListener('DOMContentLoaded', async () => {
    await loadTranscripts();
    await loadTasks();

    // The dashboard links here with ?id=
    const linked = new URLSearchParams(window.location.search).get('id');
    if (linked) editTask(Number(linked));
});
