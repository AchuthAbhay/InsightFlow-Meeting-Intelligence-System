/**
 * Get the text of a TXT, PDF or DOCX file from the server.
 * Returns { text, warning }; throws an error with a readable message on failure.
 */
async function readDocumentText(file) {
    const formData = new FormData();
    formData.append('document', file);
    const response = await fetch('/api/extract-text', { method: 'POST', body: formData });
    const data = await response.json();
    if (!data.success) throw new Error(data.error || 'The document could not be read');
    return data;
}
