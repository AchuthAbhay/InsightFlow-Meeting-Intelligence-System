/**
 * Fill the signed-in user's name, avatar and pending task count.
 */
async function loadUserHeader() {
    const [profile, tasks] = await Promise.all(
        ['/api/user/profile', '/api/tasks/stats'].map((url) => fetch(url).then((response) => response.json()))
    );

    if (profile.success) {
        const name = profile.user.full_name || profile.user.username;
        document.getElementById('userName').textContent = name;
        document.getElementById('userRole').textContent = profile.user.job_title || '';
        document.getElementById('headerProfileImg').src =
            `https://ui-avatars.com/api/?name=${encodeURIComponent(name)}&background=6366F1&color=fff`;
    }
    if (tasks.success) {
        document.getElementById('notificationBadge').textContent = tasks.stats.pending;
    }
}

document.addEventListener('DOMContentLoaded', () => {
    loadUserHeader().catch((error) => console.error('Failed to load user header:', error));
});
