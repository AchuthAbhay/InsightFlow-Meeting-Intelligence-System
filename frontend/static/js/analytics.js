// ========== ANALYTICS FUNCTIONALITY ==========

// Chart instances
let activityChart = null;
let sentimentChart = null;

// Data stores
let transcripts = [];
let summaries = [];
let tasks = [];
let sentimentHistory = [];

// Date range
let currentDateRange = 'week';
let startDate = null;
let endDate = null;

// Load everything the user has saved
async function loadAllData() {
    try {
        const response = await fetch('/api/history');
        const data = await response.json();
        if (!data.success) throw new Error(data.error || `server error ${response.status}`);
        ({ transcripts, summaries, tasks, sentiments: sentimentHistory } = data);
    } catch (error) {
        console.error('Failed to load analytics:', error);
        showNotification(`Could not load your data: ${error.message}`, 'error');
    }
}

// Initialize charts
function initCharts() {
    const ctx1 = document.getElementById('activityChart').getContext('2d');
    const ctx2 = document.getElementById('sentimentChart').getContext('2d');

    // Activity Chart
    if (activityChart) activityChart.destroy();
    activityChart = new Chart(ctx1, {
        type: 'bar',
        data: {
            labels: getLast7Days(),
            datasets: [
                {
                    label: 'Transcriptions',
                    data: getActivityData(transcripts),
                    backgroundColor: '#ff7d3f',
                    borderRadius: 6
                },
                {
                    label: 'Summaries',
                    data: getActivityData(summaries),
                    backgroundColor: '#7fd6a4',
                    borderRadius: 6
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    position: 'bottom',
                    labels: { color: '#d6d3d1', boxWidth: 12, padding: 16 }
                }
            },
            scales: {
                y: {
                    beginAtZero: true,
                    grid: {
                        color: '#2a2928'
                    },
                    ticks: {
                        color: '#a3a09e',
                        precision: 0
                    }
                },
                x: {
                    grid: {
                        display: false
                    },
                    ticks: {
                        color: '#a3a09e'
                    }
                }
            }
        }
    });

    // Sentiment Chart
    if (sentimentChart) sentimentChart.destroy();
    sentimentChart = new Chart(ctx2, {
        type: 'doughnut',
        data: {
            labels: ['Positive', 'Neutral', 'Negative', 'Mixed'],
            datasets: [{
                data: Object.values(getSentimentData()),
                backgroundColor: ['#7fd6a4', '#f0c068', '#ff7b74', '#b39ddb'],
                borderWidth: 0
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    position: 'bottom',
                    labels: { color: '#d6d3d1', boxWidth: 12, padding: 16 }
                }
            },
            cutout: '70%'
        }
    });
}

// Get last 7 days labels
function getLast7Days() {
    const days = [];
    for (let i = 6; i >= 0; i--) {
        const d = new Date();
        d.setDate(d.getDate() - i);
        days.push(d.toLocaleDateString('en-US', { weekday: 'short' }));
    }
    return days;
}

// Get activity data for charts
function getActivityData(items) {
    const data = [];
    for (let i = 6; i >= 0; i--) {
        const date = new Date();
        date.setDate(date.getDate() - i);
        data.push(items.filter(item => new Date(item.created_at).toDateString() === date.toDateString()).length);
    }
    return data;
}

// Get sentiment data
function getSentimentData() {
    const filtered = filterByDateRange(sentimentHistory);
    const count = (sentiment) => filtered.filter(s => s.sentiment === sentiment).length;
    return {
        positive: count('Positive'),
        neutral: count('Neutral'),
        negative: count('Negative'),
        mixed: count('Mixed')
    };
}

// Start and end of the selected range, or null for all time
function getRange() {
    if (currentDateRange === 'custom') return { start: startDate, end: endDate };
    if (currentDateRange === 'all') return null;

    const end = new Date();
    const start = new Date();
    if (currentDateRange === 'week') start.setDate(end.getDate() - 7);
    if (currentDateRange === 'month') start.setMonth(end.getMonth() - 1);
    if (currentDateRange === 'quarter') start.setMonth(end.getMonth() - 3);
    if (currentDateRange === 'year') start.setFullYear(end.getFullYear() - 1);
    return { start, end };
}

// Filter data by date range
function filterByDateRange(data, range = getRange()) {
    if (!range) return data;
    return data.filter(item => {
        const itemDate = new Date(item.created_at);
        return itemDate >= range.start && itemDate <= range.end;
    });
}

// Filter data to the equally long period just before the selected one
function filterByPreviousRange(data) {
    const range = getRange();
    if (!range) return [];
    const end = new Date(range.start - 1);
    return filterByDateRange(data, { start: new Date(end - (range.end - range.start)), end });
}

function sumHours(items) {
    return items.reduce((sum, t) => sum + t.duration, 0) / 3600;
}

// Show the change from the previous period; blank when there is nothing to compare
function showChange(id, current, previous) {
    const element = document.getElementById(id);
    element.hidden = !previous;
    if (!previous) return;

    const change = Math.round((current - previous) / previous * 100);
    element.textContent = `${change > 0 ? '+' : ''}${change}%`;
    element.title = 'Compared with the previous period';
    element.className = `stat-change ${change < 0 ? 'change-negative' : 'change-positive'}`;
}

// Update all statistics
function updateAllStats() {
    const filteredTranscripts = filterByDateRange(transcripts);
    const filteredSummaries = filterByDateRange(summaries);
    const filteredTasks = filterByDateRange(tasks);

    // Update stat numbers
    document.getElementById('totalTranscriptions').textContent = filteredTranscripts.length;
    document.getElementById('totalSummaries').textContent = filteredSummaries.length;
    document.getElementById('totalTasks').textContent = filteredTasks.length;

    const hours = sumHours(filteredTranscripts);
    document.getElementById('totalHours').textContent = Math.round(hours * 10) / 10;

    showChange('transcriptionChange', filteredTranscripts.length, filterByPreviousRange(transcripts).length);
    showChange('summaryChange', filteredSummaries.length, filterByPreviousRange(summaries).length);
    showChange('taskChange', filteredTasks.length, filterByPreviousRange(tasks).length);
    showChange('hoursChange', hours, sumHours(filterByPreviousRange(transcripts)));

    // Task completion rate
    const completed = filteredTasks.filter(t => t.status === 'completed').length;
    const pending = filteredTasks.length - completed;
    const completionRate = filteredTasks.length ? Math.round((completed / filteredTasks.length) * 100) : 0;

    document.getElementById('taskCompletionRate').textContent = completionRate + '%';
    document.getElementById('taskProgress').style.width = completionRate + '%';
    document.getElementById('completedTasks').textContent = completed + ' completed';
    document.getElementById('pendingTasks').textContent = pending + ' pending';

    // Transcription confidence, for transcripts where it was measured
    const confidences = filteredTranscripts
        .filter(t => t.confidence !== null)
        .map(t => Math.round(t.confidence * 100));
    const avgConf = confidences.length
        ? Math.round(confidences.reduce((sum, c) => sum + c, 0) / confidences.length)
        : null;
    const percent = (value) => confidences.length ? `${value}%` : 'N/A';
    document.getElementById('avgConfidence').textContent = percent(avgConf);
    document.getElementById('confidenceProgress').style.width = `${avgConf || 0}%`;
    document.getElementById('highestConfidence').textContent = percent(Math.max(...confidences));
    document.getElementById('lowestConfidence').textContent = percent(Math.min(...confidences));

    // Update activity count
    document.getElementById('activityCount').textContent = 
        (filteredTranscripts.length + filteredSummaries.length + filteredTasks.length) + ' activities';

    // Update charts
    if (activityChart) {
        activityChart.data.datasets[0].data = getActivityData(transcripts);
        activityChart.data.datasets[1].data = getActivityData(summaries);
        activityChart.update();
    }

    if (sentimentChart) {
        const counts = Object.values(getSentimentData());
        document.getElementById('sentimentEmpty').hidden = counts.some(count => count > 0);
        sentimentChart.data.datasets[0].data = counts;
        sentimentChart.update();
    }
}

// The 10 newest items in the selected range
function getRecentActivities() {
    return [
        ...filterByDateRange(transcripts).map(t => ({
            type: 'transcript',
            title: t.title,
            desc: `${t.segment_count} segments · ${new Date(t.created_at).toLocaleDateString()}`,
            time: t.created_at,
            icon: 'fa-microphone',
            color: '#ff7d3f'
        })),
        ...filterByDateRange(summaries).map(s => ({
            type: 'summary',
            title: s.title,
            desc: `${s.word_count} words · ${s.type || 'summary'}`,
            time: s.created_at,
            icon: 'fa-file-alt',
            color: '#7fd6a4'
        })),
        ...filterByDateRange(tasks).map(t => ({
            type: 'task',
            title: t.title,
            desc: `${t.status === 'completed' ? 'Completed' : 'Pending'} · ${t.assignee || 'Unassigned'}`,
            time: t.created_at,
            icon: 'fa-tasks',
            color: '#f0c068'
        }))
    ].sort((a, b) => new Date(b.time) - new Date(a.time)).slice(0, 10);
}

// Update timeline
function updateTimeline() {
    const timelineList = document.getElementById('timelineList');
    const activities = getRecentActivities();

    if (activities.length === 0) {
        timelineList.innerHTML = `
            <div class="empty-state">
                <i class="fas fa-clock"></i>
                <p>No activity in this period</p>
            </div>
        `;
        return;
    }

    timelineList.innerHTML = activities.map(a => `
        <div class="timeline-item">
            <div class="timeline-time">${formatTimeAgo(a.time)}</div>
            <div class="timeline-content">
                <div class="timeline-title">
                    <i class="fas ${a.icon}" style="color: ${a.color}; margin-right: 8px; font-size: 14px;"></i>
                    ${escapeHtml(a.title)}
                </div>
                <div class="timeline-desc">${escapeHtml(a.desc)}</div>
            </div>
            <span class="timeline-type">${escapeHtml(a.type)}</span>
        </div>
    `).join('');
}

// Format time ago
function formatTimeAgo(timestamp) {
    const date = new Date(timestamp);
    const now = new Date();
    const diffMs = now - date;
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMs / 3600000);
    const diffDays = Math.floor(diffMs / 86400000);

    if (diffMins < 60) return `${diffMins}m ago`;
    if (diffHours < 24) return `${diffHours}h ago`;
    if (diffDays < 7) return `${diffDays}d ago`;
    return date.toLocaleDateString();
}

// Set date range
function setDateRange(range) {
    currentDateRange = range;

    // Update active button
    document.querySelectorAll('.range-btn').forEach(btn => {
        btn.classList.remove('active');
    });
    document.getElementById(`range${range.charAt(0).toUpperCase() + range.slice(1)}`).classList.add('active');

    // Clear custom dates
    startDate = null;
    endDate = null;
    document.getElementById('startDate').value = '';
    document.getElementById('endDate').value = '';

    updateAllStats();
    updateTimeline();
}

// Update custom range
function updateCustomRange() {
    const start = document.getElementById('startDate').value;
    const end = document.getElementById('endDate').value;

    if (start && end) {
        currentDateRange = 'custom';
        startDate = new Date(`${start}T00:00:00`);
        endDate = new Date(`${end}T23:59:59.999`);

        // Update active button
        document.querySelectorAll('.range-btn').forEach(btn => {
            btn.classList.remove('active');
        });

        updateAllStats();
        updateTimeline();
    }
}

// Export report
function exportReport(format) {
    const date = new Date().toISOString().slice(0,10);
    const fileName = `analytics_report_${date}`;

    // Prepare report data
    const reportData = {
        generated: new Date().toLocaleString(),
        dateRange: currentDateRange === 'custom'
            ? `${startDate.toLocaleDateString()} to ${endDate.toLocaleDateString()}`
            : currentDateRange,
        statistics: {
            transcriptions: document.getElementById('totalTranscriptions').textContent,
            summaries: document.getElementById('totalSummaries').textContent,
            tasks: document.getElementById('totalTasks').textContent,
            hours: document.getElementById('totalHours').textContent,
            completionRate: document.getElementById('taskCompletionRate').textContent,
            avgConfidence: document.getElementById('avgConfidence').textContent
        },
        sentimentDistribution: getSentimentData(),
        recentActivities: getRecentActivities().map(a => ({
            type: a.type.charAt(0).toUpperCase() + a.type.slice(1),
            name: a.title,
            date: new Date(a.time).toLocaleString()
        }))
    };

    switch(format) {
        case 'txt':
            exportTXT(reportData, fileName);
            break;
        case 'pdf':
            exportPDF(reportData, fileName);
            break;
        case 'doc':
            exportDOC(reportData, fileName);
            break;
        case 'csv':
            exportCSV(reportData, fileName);
            break;
    }
}

// Export as TXT
function exportTXT(data, fileName) {
    let content = 'INSIGHTFLOW AI ANALYTICS REPORT\n';
    content += '='.repeat(50) + '\n\n';
    content += `Generated: ${data.generated}\n`;
    content += `Date Range: ${data.dateRange}\n\n`;

    content += 'STATISTICS\n';
    content += '-'.repeat(30) + '\n';
    content += `Transcriptions: ${data.statistics.transcriptions}\n`;
    content += `Summaries: ${data.statistics.summaries}\n`;
    content += `Tasks: ${data.statistics.tasks}\n`;
    content += `Hours Recorded: ${data.statistics.hours}\n`;
    content += `Task Completion: ${data.statistics.completionRate}\n`;
    content += `Avg Confidence: ${data.statistics.avgConfidence}\n\n`;

    content += 'SENTIMENT DISTRIBUTION\n';
    content += '-'.repeat(30) + '\n';
    content += `Positive: ${data.sentimentDistribution.positive}\n`;
    content += `Neutral: ${data.sentimentDistribution.neutral}\n`;
    content += `Negative: ${data.sentimentDistribution.negative}\n`;
    content += `Mixed: ${data.sentimentDistribution.mixed}\n\n`;

    content += 'RECENT ACTIVITIES\n';
    content += '-'.repeat(30) + '\n';
    data.recentActivities.forEach(a => {
        content += `${a.type}: ${a.name} (${a.date})\n`;
    });

    const blob = new Blob([content], { type: 'text/plain' });
    downloadBlob(blob, `${fileName}.txt`);
}

// Export as PDF (HTML format)
function exportPDF(data, fileName) {
    const htmlContent = `
        <!DOCTYPE html>
        <html>
        <head>
            <title>Analytics Report</title>
            <style>
                body { font-family: Arial, sans-serif; padding: 40px; max-width: 800px; margin: 0 auto; }
                h1 { color: #ff7d3f; border-bottom: 2px solid #ff7d3f; padding-bottom: 10px; }
                h2 { color: #b39ddb; margin-top: 30px; }
                .section { background: #f8f9fa; padding: 20px; border-radius: 10px; margin: 20px 0; }
                .stat { display: inline-block; width: 45%; margin: 10px; padding: 15px; background: white; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.1); }
                .stat-label { color: #666; font-size: 12px; }
                .stat-value { color: #ff7d3f; font-size: 24px; font-weight: bold; }
                table { width: 100%; border-collapse: collapse; margin: 20px 0; }
                th { background: #ff7d3f; color: white; padding: 10px; text-align: left; }
                td { padding: 10px; border-bottom: 1px solid #e2e8f0; }
                .footer { margin-top: 40px; color: #666; font-size: 12px; text-align: center; }
            </style>
        </head>
        <body>
            <h1>InsightFlow AI Analytics Report</h1>
            <p><em>Generated: ${data.generated} | Date Range: ${data.dateRange}</em></p>

            <div class="section">
                <h2>Key Statistics</h2>
                <div class="stat">
                    <div class="stat-label">Transcriptions</div>
                    <div class="stat-value">${data.statistics.transcriptions}</div>
                </div>
                <div class="stat">
                    <div class="stat-label">Summaries</div>
                    <div class="stat-value">${data.statistics.summaries}</div>
                </div>
                <div class="stat">
                    <div class="stat-label">Tasks</div>
                    <div class="stat-value">${data.statistics.tasks}</div>
                </div>
                <div class="stat">
                    <div class="stat-label">Hours Recorded</div>
                    <div class="stat-value">${data.statistics.hours}</div>
                </div>
                <div class="stat">
                    <div class="stat-label">Task Completion</div>
                    <div class="stat-value">${data.statistics.completionRate}</div>
                </div>
                <div class="stat">
                    <div class="stat-label">Avg Confidence</div>
                    <div class="stat-value">${data.statistics.avgConfidence}</div>
                </div>
            </div>

            <div class="section">
                <h2>Sentiment Distribution</h2>
                <ul>
                    <li>Positive: ${data.sentimentDistribution.positive}</li>
                    <li>Neutral: ${data.sentimentDistribution.neutral}</li>
                    <li>Negative: ${data.sentimentDistribution.negative}</li>
                    <li>Mixed: ${data.sentimentDistribution.mixed}</li>
                </ul>
            </div>

            <div class="section">
                <h2>Recent Activities</h2>
                <table>
                    <tr>
                        <th>Type</th>
                        <th>Name</th>
                        <th>Date</th>
                    </tr>
                    ${data.recentActivities.map(a => `
                        <tr>
                            <td>${escapeHtml(a.type)}</td>
                            <td>${escapeHtml(a.name)}</td>
                            <td>${a.date}</td>
                        </tr>
                    `).join('')}
                </table>
            </div>

            <div class="footer">
                <p>Generated by InsightFlow AI Analytics • ${new Date().toLocaleString()}</p>
            </div>
        </body>
        </html>
    `;

    printPage(htmlContent);
}

// Export as DOC
function exportDOC(data, fileName) {
    const docContent = `
        <!DOCTYPE html>
        <html>
        <head>
            <title>Analytics Report</title>
            <style>
                body { font-family: 'Calibri', sans-serif; padding: 40px; }
                h1 { color: #ff7d3f; font-size: 28px; }
                h2 { color: #b39ddb; margin-top: 25px; }
                .section { margin: 20px 0; }
                table { width: 100%; border-collapse: collapse; }
                th { background: #ff7d3f; color: white; padding: 10px; }
                td { padding: 8px; border-bottom: 1px solid #ddd; }
            </style>
        </head>
        <body>
            <h1>InsightFlow AI Analytics Report</h1>
            <p>Generated: ${data.generated} | Date Range: ${data.dateRange}</p>

            <h2>Key Statistics</h2>
            <table>
                <tr><td>Transcriptions:</td><td>${data.statistics.transcriptions}</td></tr>
                <tr><td>Summaries:</td><td>${data.statistics.summaries}</td></tr>
                <tr><td>Tasks:</td><td>${data.statistics.tasks}</td></tr>
                <tr><td>Hours Recorded:</td><td>${data.statistics.hours}</td></tr>
                <tr><td>Task Completion:</td><td>${data.statistics.completionRate}</td></tr>
                <tr><td>Avg Confidence:</td><td>${data.statistics.avgConfidence}</td></tr>
            </table>

            <h2>Sentiment Distribution</h2>
            <table>
                <tr><td>Positive:</td><td>${data.sentimentDistribution.positive}</td></tr>
                <tr><td>Neutral:</td><td>${data.sentimentDistribution.neutral}</td></tr>
                <tr><td>Negative:</td><td>${data.sentimentDistribution.negative}</td></tr>
                <tr><td>Mixed:</td><td>${data.sentimentDistribution.mixed}</td></tr>
            </table>

            <h2>Recent Activities</h2>
            <table>
                <tr>
                    <th>Type</th>
                    <th>Name</th>
                    <th>Date</th>
                </tr>
                ${data.recentActivities.map(a => `
                    <tr>
                        <td>${escapeHtml(a.type)}</td>
                        <td>${escapeHtml(a.name)}</td>
                        <td>${a.date}</td>
                    </tr>
                `).join('')}
            </table>

            <p style="margin-top: 40px; color: #666;">Generated by InsightFlow AI</p>
        </body>
        </html>
    `;

    const blob = new Blob([docContent], { type: 'application/msword' });
    downloadBlob(blob, `${fileName}.doc`);
}

// Export as CSV
function exportCSV(data, fileName) {
    const rows = [];
    // Quote values, and stop spreadsheets running names that look like formulas
    const cell = (value) => `"${String(value).replace(/^(?=[=+\-@])/, "'").replace(/"/g, '""')}"`;

    // Header
    rows.push('InsightFlow AI Analytics Report');
    rows.push(`Generated,${cell(data.generated)}`);
    rows.push(`Date Range,${cell(data.dateRange)}`);
    rows.push('');

    // Statistics
    rows.push('Statistics');
    rows.push(`Transcriptions,${data.statistics.transcriptions}`);
    rows.push(`Summaries,${data.statistics.summaries}`);
    rows.push(`Tasks,${data.statistics.tasks}`);
    rows.push(`Hours Recorded,${data.statistics.hours}`);
    rows.push(`Task Completion,${data.statistics.completionRate}`);
    rows.push(`Avg Confidence,${data.statistics.avgConfidence}`);
    rows.push('');

    // Sentiment
    rows.push('Sentiment Distribution');
    rows.push(`Positive,${data.sentimentDistribution.positive}`);
    rows.push(`Neutral,${data.sentimentDistribution.neutral}`);
    rows.push(`Negative,${data.sentimentDistribution.negative}`);
    rows.push(`Mixed,${data.sentimentDistribution.mixed}`);
    rows.push('');

    // Activities
    rows.push('Recent Activities');
    rows.push('Type,Name,Date');
    data.recentActivities.forEach(a => {
        rows.push(`${a.type},${cell(a.name)},${cell(a.date)}`);
    });

    const blob = new Blob([rows.join('\n')], { type: 'text/csv' });
    downloadBlob(blob, `${fileName}.csv`);
}

// Download blob
function downloadBlob(blob, fileName) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showNotification(`Report downloaded as ${fileName}`, 'success');
}

// Initialize
loadAllData().then(() => {
    initCharts();
    updateAllStats();
    updateTimeline();
});
