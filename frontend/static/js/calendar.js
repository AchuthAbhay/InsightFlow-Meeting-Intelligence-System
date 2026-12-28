// ========== CALENDAR INTEGRATION ==========

// Calendar state
let currentDate = new Date();
let selectedDate = new Date();
let calendarEvents = [];
let currentEventType = 'meeting';

// Auto-sync tasks from tasks module
async function syncTasksFromBackend() {
    try {
        const response = await fetch('/api/tasks');
        const data = await response.json();
        if (data.success && data.tasks) {
            data.tasks.forEach(task => {
                // Check if task has a deadline
                if (task.deadline && task.deadline !== 'No deadline' && task.deadline !== null) {
                    const deadlineDate = new Date(task.deadline);
                    if (!isNaN(deadlineDate.getTime())) {
                        const dateStr = deadlineDate.toISOString().split('T')[0];
                        const timeStr = task.time || '09:00';

                        // Check if this task is already in calendar
                        const exists = calendarEvents.some(e => 
                            e.source === 'task' && e.sourceId === task.id
                        );

                        if (!exists) {
                            calendarEvents.push({
                                id: `task_${task.id}_${Date.now()}`,
                                source: 'task',
                                sourceId: task.id,
                                title: task.title,
                                description: `Task assigned to ${task.assignee || 'Unassigned'} | Priority: ${task.priority || 'medium'}`,
                                date: dateStr,
                                time: timeStr,
                                type: 'task',
                                status: task.status || 'pending',
                                reminder: true,
                                reminderTime: 15,
                                createdAt: new Date().toISOString()
                            });
                        } else {
                            // Update existing task in calendar
                            const existingEvent = calendarEvents.find(e => e.source === 'task' && e.sourceId === task.id);
                            if (existingEvent) {
                                existingEvent.title = task.title;
                                existingEvent.description = `Task assigned to ${task.assignee || 'Unassigned'} | Priority: ${task.priority || 'medium'}`;
                                existingEvent.status = task.status || 'pending';
                                if (task.deadline) {
                                    existingEvent.date = new Date(task.deadline).toISOString().split('T')[0];
                                }
                            }
                        }
                    }
                }
            });

            // Save to localStorage
            localStorage.setItem('calendarEvents', JSON.stringify(calendarEvents));
            updateStats();
            renderCalendar();
            renderEventsForSelectedDate();
        }
    } catch (error) {
        console.error('Error syncing tasks:', error);
    }
}

// Load events from localStorage
function loadEvents() {
    try {
        calendarEvents = JSON.parse(localStorage.getItem('calendarEvents')) || [];
    } catch (e) {
        console.error('Error loading events:', e);
        calendarEvents = [];
    }

    // Sync tasks from backend
    syncTasksFromBackend();
    updateStats();
    renderCalendar();
    renderEventsForSelectedDate();
}

// Update statistics
function updateStats() {
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0);

    const monthEvents = calendarEvents.filter(e => {
        const eventDate = new Date(e.date);
        return eventDate >= monthStart && eventDate <= monthEnd;
    });

    document.getElementById('totalEvents').textContent = monthEvents.length;
    document.getElementById('totalMeetings').textContent = monthEvents.filter(e => e.type === 'meeting').length;
    document.getElementById('totalCalendarTasks').textContent = monthEvents.filter(e => e.type === 'task').length;

    const weekEnd = new Date(now);
    weekEnd.setDate(now.getDate() + 7);
    const weekDeadlines = calendarEvents.filter(e => {
        if (e.type !== 'deadline') return false;
        const day = String(e.date).slice(0, 10);
        return day >= localDate(now) && day <= localDate(weekEnd);
    });
    document.getElementById('totalDeadlines').textContent = weekDeadlines.length;
}

// Render calendar
function renderCalendar() {
    const year = currentDate.getFullYear();
    const month = currentDate.getMonth();

    document.getElementById('monthYear').textContent = 
        currentDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);
    const startDay = firstDay.getDay();
    const totalDays = lastDay.getDate();
    const prevMonthLastDay = new Date(year, month, 0).getDate();

    let html = '';

    // Previous month days
    for (let i = startDay - 1; i >= 0; i--) {
        const day = prevMonthLastDay - i;
        const date = new Date(year, month - 1, day);
        html += renderDay(date, true);
    }

    // Current month days
    for (let day = 1; day <= totalDays; day++) {
        const date = new Date(year, month, day);
        html += renderDay(date, false);
    }

    // Next month days
    const remainingCells = 42 - (startDay + totalDays);
    for (let day = 1; day <= remainingCells; day++) {
        const date = new Date(year, month + 1, day);
        html += renderDay(date, true);
    }

    document.getElementById('calendarDays').innerHTML = html;
}

function renderDay(date, isOtherMonth) {
    const today = new Date();
    const isToday = date.toDateString() === today.toDateString();

    const dayEvents = calendarEvents.filter(e => {
        const eventDate = new Date(e.date);
        return eventDate.toDateString() === date.toDateString();
    });

    const eventCount = dayEvents.length;
    const displayEvents = dayEvents.slice(0, 3);

    return `
        <div class="calendar-day ${isOtherMonth ? 'other-month' : ''} ${isToday ? 'today' : ''}" onclick="selectDate('${date.toISOString()}')">
            <div class="day-number">${date.getDate()}</div>
            <div class="day-events">
                ${displayEvents.map(e => `
                    <div class="day-event" style="background: ${getEventColor(e.type)}">
                        ${escapeHtml(e.title.substring(0, 15))}${e.title.length > 15 ? '...' : ''}
                        ${e.reminder ? '<i class="fas fa-bell"></i>' : ''}
                    </div>
                `).join('')}
                ${eventCount > 3 ? `<div class="event-more">+${eventCount - 3} more</div>` : ''}
            </div>
        </div>
    `;
}

function getEventColor(type) {
    switch(type) {
        case 'meeting': return '#ff7d3f';
        case 'task': return '#f0c068';
        case 'deadline': return '#ff7b74';
        default: return '#b39ddb';
    }
}

function selectDate(dateStr) {
    selectedDate = new Date(dateStr);
    renderCalendar();
    renderEventsForSelectedDate();
}

function renderEventsForSelectedDate() {
    const eventsList = document.getElementById('eventsList');

    const dayEvents = calendarEvents.filter(e => {
        const eventDate = new Date(e.date);
        return eventDate.toDateString() === selectedDate.toDateString();
    });

    document.getElementById('selectedDateDisplay').textContent = 
        selectedDate.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });

    if (dayEvents.length === 0) {
        eventsList.innerHTML = `<div class="empty-state"><i class="fas fa-calendar-plus"></i><p>No events for this date. Tasks with a deadline appear here by themselves.</p></div>`;
        return;
    }

    const meetings = dayEvents.filter(e => e.type === 'meeting');
    const tasks = dayEvents.filter(e => e.type === 'task');
    const deadlines = dayEvents.filter(e => e.type === 'deadline');

    let html = '';

    if (meetings.length > 0) {
        html += `<div class="events-section"><h4><i class="fas fa-video" style="color: var(--accent);"></i> Meetings</h4>${meetings.map(e => renderEventItem(e)).join('')}</div>`;
    }
    if (tasks.length > 0) {
        html += `<div class="events-section"><h4><i class="fas fa-tasks" style="color: var(--warn);"></i> Tasks</h4>${tasks.map(e => renderEventItem(e)).join('')}</div>`;
    }
    if (deadlines.length > 0) {
        html += `<div class="events-section"><h4><i class="fas fa-hourglass-end" style="color: var(--bad);"></i> Deadlines</h4>${deadlines.map(e => renderEventItem(e)).join('')}</div>`;
    }

    eventsList.innerHTML = html;
}

function renderEventItem(event) {
    const typeClass = `type-${event.type}`;
    const statusBadge = event.status === 'completed' ? 
        '<span class="type-badge">Done</span>' : 
        '<span class="type-badge">Open</span>';

    return `
        <div class="event-item" onclick="viewEvent('${event.id}')">
            <div class="event-time">
                <i class="fas fa-clock"></i> ${escapeHtml(event.time || 'All day')}
                ${event.reminder ? '<i class="fas fa-bell" style="color: var(--accent);"></i>' : ''}
            </div>
            <div class="event-title">
                ${escapeHtml(event.title)}
                ${event.source === 'task' ? statusBadge : ''}
            </div>
            <div class="event-desc">
                <span class="event-type ${typeClass}">${event.type}</span>
                <span>${escapeHtml(event.description || '')}</span>
            </div>
            <div class="event-actions">
                <button class="event-action-btn" onclick="editEvent('${event.id}', event)"><i class="fas fa-edit"></i></button>
                <button class="event-action-btn delete" onclick="deleteEvent('${event.id}', event)"><i class="fas fa-trash"></i></button>
            </div>
        </div>
    `;
}

// Navigation
function previousMonth() { currentDate.setMonth(currentDate.getMonth() - 1); renderCalendar(); }
function nextMonth() { currentDate.setMonth(currentDate.getMonth() + 1); renderCalendar(); }
function goToToday() { currentDate = new Date(); selectedDate = new Date(); renderCalendar(); renderEventsForSelectedDate(); }

// Event CRUD
function selectEventType(type) {
    currentEventType = type;
    document.querySelectorAll('.type-option').forEach(opt => opt.classList.remove('selected'));
    const element = document.getElementById(`type${type.charAt(0).toUpperCase() + type.slice(1)}`);
    if (element) element.classList.add('selected');
}

function openAddEventModal() {
    const modal = document.createElement('div');
    modal.className = 'modal';
    const defaultDate = localDate(selectedDate);
    const defaultTime = new Date().toTimeString().slice(0, 5);

    modal.innerHTML = `
        <div class="modal-content">
            <div class="modal-header"><h3><i class="fas fa-plus-circle"></i> Add Event</h3><button class="close-modal" onclick="this.closest('.modal').remove()">&times;</button></div>
            <div class="modal-field"><label>Event Title *</label><input type="text" id="eventTitle" placeholder="Enter event title..."></div>
            <div class="modal-row"><div class="modal-field"><label>Date</label><input type="date" id="eventDate" value="${defaultDate}"></div><div class="modal-field"><label>Time</label><input type="time" id="eventTime" value="${defaultTime}"></div></div>
            <div class="modal-field"><label>Event Type</label><div class="type-selector"><div class="type-option meeting selected" onclick="selectEventType('meeting')" id="typeMeeting"><i class="fas fa-video"></i> Meeting</div><div class="type-option task" onclick="selectEventType('task')" id="typeTask"><i class="fas fa-tasks"></i> Task</div><div class="type-option deadline" onclick="selectEventType('deadline')" id="typeDeadline"><i class="fas fa-hourglass-end"></i> Deadline</div></div></div>
            <div class="modal-field"><label class="check"><input type="checkbox" id="eventReminder" checked> <span>Set Reminder</span></label></div>
            <div class="modal-field" id="reminderOptions"><label>Remind me</label><select id="reminderTime"><option value="5">5 minutes before</option><option value="10">10 minutes before</option><option value="15" selected>15 minutes before</option><option value="30">30 minutes before</option><option value="60">1 hour before</option></select></div>
            <div class="modal-field"><label>Description (Optional)</label><textarea id="eventDescription" placeholder="Enter event description..."></textarea></div>
            <div class="modal-actions"><button class="modal-btn primary" onclick="saveEvent()">Save Event</button><button class="modal-btn secondary" onclick="this.closest('.modal').remove()">Cancel</button></div>
        </div>
    `;
    document.body.appendChild(modal);

    const reminderCheck = document.getElementById('eventReminder');
    const reminderOpts = document.getElementById('reminderOptions');
    if (reminderCheck && reminderOpts) {
        reminderCheck.addEventListener('change', (e) => { reminderOpts.style.display = e.target.checked ? 'block' : 'none'; });
    }
}

function saveEvent() {
    const title = document.getElementById('eventTitle')?.value.trim();
    if (!title) { showNotification('Please enter an event title', 'error'); return; }

    const date = document.getElementById('eventDate')?.value;
    const time = document.getElementById('eventTime')?.value;
    const description = document.getElementById('eventDescription')?.value;
    const setReminder = document.getElementById('eventReminder')?.checked || false;
    const reminderTime = setReminder ? parseInt(document.getElementById('reminderTime')?.value) : null;

    const newEvent = {
        id: `event_${Date.now()}`,
        title: title,
        date: date,
        time: time,
        description: description,
        type: currentEventType,
        source: 'manual',
        reminder: setReminder,
        reminderTime: reminderTime || 15,
        createdAt: new Date().toISOString()
    };

    calendarEvents.push(newEvent);
    localStorage.setItem('calendarEvents', JSON.stringify(calendarEvents));

    document.querySelector('.modal')?.remove();
    renderCalendar();
    renderEventsForSelectedDate();
    updateStats();
    showNotification('Event added successfully', 'success');
}

function editEvent(id, event) {
    if (event) event.stopPropagation();
    const eventData = calendarEvents.find(e => e.id === id);
    if (!eventData) return;

    const modal = document.createElement('div');
    modal.className = 'modal';
    modal.innerHTML = `
        <div class="modal-content">
            <div class="modal-header"><h3><i class="fas fa-edit"></i> Edit Event</h3><button class="close-modal" onclick="this.closest('.modal').remove()">&times;</button></div>
            <div class="modal-field"><label>Event Title</label><input type="text" id="editTitle" value="${escapeHtml(eventData.title)}"></div>
            <div class="modal-row"><div class="modal-field"><label>Date</label><input type="date" id="editDate" value="${eventData.date}"></div><div class="modal-field"><label>Time</label><input type="time" id="editTime" value="${eventData.time || '09:00'}"></div></div>
            <div class="modal-field"><label class="check"><input type="checkbox" id="editReminder" ${eventData.reminder ? 'checked' : ''}> <span>Set Reminder</span></label></div>
            <div class="modal-field" id="editReminderOptions" style="${eventData.reminder ? 'display: block;' : 'display: none;'}"><label>Remind me</label><select id="editReminderTime"><option value="5" ${eventData.reminderTime === 5 ? 'selected' : ''}>5 minutes before</option><option value="10" ${eventData.reminderTime === 10 ? 'selected' : ''}>10 minutes before</option><option value="15" ${eventData.reminderTime === 15 ? 'selected' : ''}>15 minutes before</option><option value="30" ${eventData.reminderTime === 30 ? 'selected' : ''}>30 minutes before</option><option value="60" ${eventData.reminderTime === 60 ? 'selected' : ''}>1 hour before</option></select></div>
            <div class="modal-field"><label>Description</label><textarea id="editDescription">${escapeHtml(eventData.description || '')}</textarea></div>
            <div class="modal-actions"><button class="modal-btn primary" onclick="updateEvent('${id}')">Update Event</button><button class="modal-btn secondary" onclick="this.closest('.modal').remove()">Cancel</button></div>
        </div>
    `;
    document.body.appendChild(modal);

    const reminderCheck = document.getElementById('editReminder');
    const reminderOpts = document.getElementById('editReminderOptions');
    if (reminderCheck && reminderOpts) {
        reminderCheck.addEventListener('change', (e) => { reminderOpts.style.display = e.target.checked ? 'block' : 'none'; });
    }
}

function updateEvent(id) {
    const eventData = calendarEvents.find(e => e.id === id);
    if (!eventData) return;

    const newTitle = document.getElementById('editTitle')?.value.trim();
    const newDate = document.getElementById('editDate')?.value;
    const newTime = document.getElementById('editTime')?.value;
    const newDescription = document.getElementById('editDescription')?.value;
    const setReminder = document.getElementById('editReminder')?.checked || false;
    const newReminderTime = setReminder ? parseInt(document.getElementById('editReminderTime')?.value) : null;

    if (!newTitle) { showNotification('Please enter an event title', 'error'); return; }

    eventData.title = newTitle;
    eventData.date = newDate;
    eventData.time = newTime;
    eventData.description = newDescription;
    eventData.reminder = setReminder;
    eventData.reminderTime = newReminderTime || 15;

    localStorage.setItem('calendarEvents', JSON.stringify(calendarEvents));

    document.querySelector('.modal')?.remove();
    renderCalendar();
    renderEventsForSelectedDate();
    showNotification('Event updated successfully', 'success');
}

function deleteEvent(id, event) {
    if (event) event.stopPropagation();
    if (!confirm('Are you sure you want to delete this event?')) return;

    calendarEvents = calendarEvents.filter(e => e.id !== id);
    localStorage.setItem('calendarEvents', JSON.stringify(calendarEvents));

    renderCalendar();
    renderEventsForSelectedDate();
    updateStats();
    showNotification('Event deleted successfully', 'success');
}

function viewEvent(id) {
    const event = calendarEvents.find(e => e.id === id);
    if (event) {
        showNotification(`${event.title} - ${event.date} at ${event.time || 'All day'}`, 'info');
    }
}

// Initialize
document.addEventListener('DOMContentLoaded', async () => {
    loadEvents();

});
