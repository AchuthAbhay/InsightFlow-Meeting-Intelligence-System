/**
 * Make a value safe to insert into HTML text or a quoted attribute.
 * For a string argument in an inline handler, use escapeHtml(JSON.stringify(value)).
 */
function escapeHtml(value) {
    const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
    return String(value ?? '').replace(/[&<>"']/g, (char) => entities[char]);
}
