/**
 * Sidebar, header and logout of the signed-in pages.
 */
{
    const page = document.documentElement.classList;

    document.getElementById('collapseButton').addEventListener('click', () => {
        localStorage.setItem('sidebarCollapsed', page.toggle('collapsed'));
    });

    const menuButton = document.getElementById('menuButton');
    const openMenu = (open) => {
        page.toggle('menu-open', open);
        menuButton.setAttribute('aria-expanded', open);
    };
    menuButton.addEventListener('click', () => openMenu(!page.contains('menu-open')));
    document.addEventListener('click', (event) => {
        if (!event.target.closest('#sidebar, #menuButton')) openMenu(false);
    });
    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') openMenu(false);
    });

    document.getElementById('logoutButton').addEventListener('click', async () => {
        try {
            await fetch('/api/logout', { method: 'POST' });
        } finally {
            window.location.href = '/';
        }
    });

    window.loadHeader = async () => {
        const [profile, tasks] = await Promise.all(
            ['/api/user/profile', '/api/tasks/stats'].map((url) => fetch(url).then((response) => response.json()))
        );
        if (profile.success) {
            const name = profile.user.full_name || profile.user.username;
            const avatar = document.getElementById('avatar');
            avatar.textContent = name.split(/\s+/).slice(0, 2).map((word) => [...word][0]).join('').toUpperCase();
            avatar.title = name;
        }
        if (tasks.success && tasks.stats.pending) {
            const badge = document.getElementById('taskBadge');
            badge.textContent = tasks.stats.pending;
            badge.hidden = false;
        }
    };
    loadHeader().catch((error) => console.error('Failed to load the header:', error));
}
