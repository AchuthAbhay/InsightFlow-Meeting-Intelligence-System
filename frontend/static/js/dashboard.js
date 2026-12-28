const show = (id, html) => { document.getElementById(id).innerHTML = html; };
const empty = (text, link, label) => `<p class="empty">${text} <a href="${link}">${label}</a></p>`;

function formatDuration(seconds) {
    const total = Math.round(seconds || 0);
    const minutes = Math.floor(total / 60);
    return minutes ? `${minutes}m ${total % 60}s` : `${total}s`;
}

function formatDate(value) {
    const date = new Date(value);
    const midnight = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const days = Math.round((midnight(new Date()) - midnight(date)) / 86400000);
    if (days === 0) return 'Today';
    if (days === 1) return 'Yesterday';
    if (days < 7) return `${days} days ago`;
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function item({ link, title, details, tag = '', tagClass = '' }) {
    return `
        <a class="item" href="${link}">
            <span><strong>${escapeHtml(title)}</strong><small>${escapeHtml(details.join(' · '))}</small></span>
            ${tag && `<span class="tag ${escapeHtml(tagClass)}">${escapeHtml(tag)}</span>`}
        </a>`;
}

function showActivity(createdTimes) {
    const days = [6, 5, 4, 3, 2, 1, 0].map((ago) => {
        const date = new Date();
        date.setDate(date.getDate() - ago);
        return {
            label: date.toLocaleDateString('en-US', { weekday: 'short' }),
            count: createdTimes.filter((time) => new Date(time).toDateString() === date.toDateString()).length,
        };
    });
    const most = Math.max(1, ...days.map((day) => day.count));
    show('activity', days.map(({ label, count }, index) => `
        <div class="${index === 6 ? 'today' : ''}">
            <div class="column"><b>${count}</b><i style="--share: ${count / most}"></i></div>
            <span>${label}</span>
        </div>`).join(''));
}

function showSentiment(counts) {
    const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
    if (!total) {
        show('sentiment', empty('Nothing analysed yet.', '/sentiment-analysis', 'Analyse a meeting'));
        return;
    }
    const colors = { Positive: 'var(--good)', Neutral: '#a3a09e', Negative: 'var(--bad)', Mixed: 'var(--accent)' };
    show('sentiment', Object.entries(colors).map(([label, color]) => {
        const share = (counts[label] || 0) / total;
        return `<div class="meter">${label}<i style="--share: ${share}; --color: ${color}"></i><b>${Math.round(share * 100)}%</b></div>`;
    }).join(''));
}

function showLists({ transcripts, live_sessions: sessions, tasks }) {
    show('transcripts', transcripts.map((t) => item({
        link: `/upload-transcribe?id=${t.id}`,
        title: t.title || t.filename,
        details: [formatDate(t.created_at), formatDuration(t.duration),
            t.speaker_count === 1 ? '1 speaker' : `${t.speaker_count || 0} speakers`],
    })).join('') || empty('No transcripts yet.', '/upload-transcribe', 'Upload a recording'));

    show('sessions', sessions.map((s) => item({
        link: `/live-transcription?id=${s.id}`,
        title: s.session_name,
        details: [formatDate(s.created_at), formatDuration(s.duration)],
    })).join('') || empty('No live sessions yet.', '/live-transcription', 'Start recording'));

    show('tasks', tasks.map((t) => item({
        link: `/my-tasks?id=${t.id}`,
        title: t.title,
        details: [t.assignee || 'Unassigned', ...(t.status === 'pending' ? [] : [t.status])],
        tag: t.priority || '',
        tagClass: t.priority,
    })).join('') || empty('Nothing left to do.', '/my-tasks', 'Open tasks'));
}

async function loadDashboard() {
    const data = await fetch('/api/dashboard/data').then((response) => response.json());
    if (!data.success) throw new Error(data.error);

    const { stats } = data;
    document.getElementById('welcome').textContent = `Welcome back, ${data.user_name}`;
    for (const name of ['transcripts', 'live_sessions', 'languages_used']) {
        document.getElementById(`stat_${name}`).textContent = stats[name];
    }
    document.getElementById('stat_total_hours').textContent = `${stats.total_hours}h`;

    const done = stats.tasks ? stats.completed_tasks / stats.tasks : 0;
    document.getElementById('taskProgress').textContent = `${stats.completed_tasks} of ${stats.tasks} done`;
    show('taskMeter', `<div class="meter">Progress<i style="--share: ${done}"></i><b>${Math.round(done * 100)}%</b></div>`);

    showActivity(data.activity);
    showSentiment(data.sentiment);
    showLists(data.recent);
}

document.getElementById('today').textContent =
    new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
loadDashboard().catch((error) => {
    console.error('Failed to load the dashboard:', error);
    document.getElementById('loadError').hidden = false;
});
