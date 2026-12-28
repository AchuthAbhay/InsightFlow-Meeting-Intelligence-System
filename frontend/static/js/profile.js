// ========== PROFILE FUNCTIONALITY ==========
let profile = null;
let stats = null;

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

// Load profile, settings and totals
async function loadProfile() {
    try {
        const [account, dashboard] = await Promise.all([
            callApi('/api/user/profile'),
            callApi('/api/dashboard/data')
        ]);
        profile = account.user;
        stats = {
            transcripts: dashboard.stats.transcripts,
            hours: dashboard.stats.total_hours,
            tasks: dashboard.stats.tasks
        };
        document.getElementById('emailToggle').classList.toggle('active', account.settings.email_notifications);
        document.getElementById('desktopToggle').classList.toggle('active', account.settings.desktop_notifications);
        displayProfile();
    } catch (error) {
        showNotification(`Could not load profile: ${error.message}`, 'error');
    }
}

// Display profile data
function displayProfile() {
    document.getElementById('profileName').textContent = profile.full_name || profile.username;
    document.getElementById('profileEmail').textContent = profile.email;

    document.getElementById('fullName').value = profile.full_name || '';
    document.getElementById('emailAddress').value = profile.email;
    document.getElementById('jobTitle').value = profile.job_title || '';
    document.getElementById('department').value = profile.department || '';

    document.getElementById('statTranscripts').textContent = stats.transcripts;
    document.getElementById('statHours').textContent = stats.hours;
    document.getElementById('statTasks').textContent = stats.tasks;
}

// Toggle settings
async function toggleSetting(setting, element) {
    const isActive = !element.classList.contains('active');

    try {
        await callApi('/api/user/settings', 'PUT', { [setting]: isActive });
    } catch (error) {
        showNotification(`Could not save setting: ${error.message}`, 'error');
        return;
    }

    element.classList.toggle('active', isActive);
    if (setting === 'desktop_notifications' && isActive && Notification.permission !== 'granted') {
        Notification.requestPermission();
    }
    showNotification('Setting saved', 'success');
}

// Save profile
async function saveProfile() {
    if (!profile) return;

    const value = (id) => document.getElementById(id).value.trim();
    const changes = {
        full_name: value('fullName'),
        email: value('emailAddress'),
        job_title: value('jobTitle'),
        department: value('department')
    };
    if (!changes.full_name || !changes.email) {
        showNotification('Name and email are required', 'error');
        return;
    }

    try {
        profile = (await callApi('/api/user/profile', 'PUT', changes)).user;
    } catch (error) {
        showNotification(`Profile not saved: ${error.message}`, 'error');
        return;
    }

    displayProfile();
    loadHeader();
    showNotification('Profile saved successfully!', 'success');
}

// Export profile
function exportProfile() {
    if (!profile) return;
    const exportData = {
        profile,
        stats,
        exportDate: new Date().toISOString()
    };

    const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `profile_export_${new Date().toISOString().slice(0,10)}.json`;
    a.click();
    URL.revokeObjectURL(url);

    showNotification('Profile exported successfully!', 'success');
}

// Share profile
function shareProfile() {
    if (!profile) return;
    const shareText = [profile.full_name || profile.username, profile.job_title, profile.department]
        .filter(Boolean).join(' - ');

    if (navigator.share) {
        navigator.share({
            title: 'InsightFlow AI Profile',
            text: shareText,
            url: window.location.href
        }).catch(() => {
            copyToClipboard();
        });
    } else {
        copyToClipboard();
    }

    function copyToClipboard() {
        navigator.clipboard.writeText(shareText);
        showNotification('Profile info copied to clipboard!', 'success');
    }
}

// Initialize
loadProfile();
