/**
 * Helpers shared by the signed-in pages: messages, download menus and files.
 */
function showNotification(message, type = 'info') {
    let list = document.getElementById('toasts');
    if (!list) {
        list = document.createElement('div');
        list.id = 'toasts';
        list.setAttribute('role', 'status');
        document.body.append(list);
    }
    const icons = { success: 'fa-check-circle', error: 'fa-exclamation-circle', warning: 'fa-exclamation-triangle' };
    // The same message again replaces the old one instead of piling up
    [...list.children].filter((old) => old.textContent === String(message)).forEach((old) => old.remove());
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.innerHTML = `<i class="fas ${icons[type] || 'fa-info-circle'}"></i><span>${escapeHtml(message)}</span>`;
    list.append(toast);
    setTimeout(() => toast.remove(), type === 'error' ? 6000 : 3500);
}

function saveFile(name, content, type = 'text/plain') {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([content], { type: `${type};charset=utf-8` }));
    link.download = name;
    link.click();
    URL.revokeObjectURL(link.href);
}

/** The date in the user's own time zone, as YYYY-MM-DD for date fields. */
function localDate(date) {
    return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((part) => String(part).padStart(2, '0')).join('-');
}

/** Open the browser's print window for an HTML page, where it can be saved as a PDF. */
function printPage(html) {
    const frame = document.createElement('iframe');
    frame.className = 'print-frame';
    frame.srcdoc = html;
    frame.onload = () => {
        frame.contentWindow.onafterprint = () => frame.remove();
        frame.contentWindow.focus();
        frame.contentWindow.print();
    };
    document.body.append(frame);
}

// Download menus open on click and close on any other click
document.addEventListener('click', (event) => {
    const button = event.target.closest('.download-dropdown > .action-btn');
    document.querySelectorAll('.dropdown-content').forEach((menu) => {
        menu.classList.toggle('show', button?.nextElementSibling === menu && !menu.classList.contains('show'));
    });
});

// The newest dialog closes with Escape or a click beside it
document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') [...document.querySelectorAll('.modal, .modal-overlay')].pop()?.remove();
});
