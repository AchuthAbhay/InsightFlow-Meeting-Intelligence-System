# modules/document_reader.py
"""Read the text of uploaded TXT, PDF and Word documents."""
import io
import logging
import os
import threading
import zipfile

import pypdfium2 as pdfium
import pypdfium2.raw as pdfium_raw
from docx import Document
from docx.table import Table

logger = logging.getLogger(__name__)

MAX_DOCUMENT_BYTES = 10 * 1024 * 1024
MAX_PDF_PAGES = 500
MAX_UNZIPPED_BYTES = 200 * 1024 * 1024  # a small Word file can unpack to a huge one

_pdf_lock = threading.Lock()  # PDFium can only do one thing at a time


class DocumentError(Exception):
    """The document can't be read; the message is shown to the user"""


def read_document(data, filename):
    """
    Return (text, warning). The warning is None unless part of the document
    could not be read. Raises DocumentError if there is no readable text.
    """
    if len(data) > MAX_DOCUMENT_BYTES:
        raise DocumentError(f"The document is larger than {MAX_DOCUMENT_BYTES // (1024 * 1024)} MB.")

    extension = os.path.splitext(filename)[1].lower()
    if extension == '.doc':
        raise DocumentError("Old Word files (.doc) can't be read. Open it in Word, save it as .docx and try again.")
    readers = {'.txt': _read_txt, '.pdf': _read_pdf, '.docx': _read_docx}
    if extension not in readers:
        raise DocumentError("Please upload a TXT, PDF or DOCX file.")

    try:
        text, warning = readers[extension](data)
    except DocumentError:
        raise
    except Exception as e:
        logger.warning("Could not read %s document: %s", extension, e)
        raise DocumentError("This file can't be opened. It may be damaged or not really a "
                            f"{extension[1:].upper()} file.") from e

    # Some PDFs contain characters that can't be stored
    text = text.replace('\x00', '').encode('utf-8', 'ignore').decode('utf-8').strip()
    if not text:
        if extension == '.pdf':
            raise DocumentError("No text was found in this PDF. It may be a scan, which can't be read yet.")
        raise DocumentError("This document has no text.")
    return text, warning


def _read_txt(data):
    if data.startswith((b'\xff\xfe', b'\xfe\xff')):
        return data.decode('utf-16'), None
    if b'\x00' in data:
        raise DocumentError("This is not a text file.")
    try:
        return data.decode('utf-8-sig'), None
    except UnicodeDecodeError:
        return data.decode('cp1252', 'replace'), None


def _read_pdf(data):
    with _pdf_lock:
        try:
            pdf = pdfium.PdfDocument(data)
        except pdfium.PdfiumError as e:
            if pdfium_raw.FPDF_GetLastError() == pdfium_raw.FPDF_ERR_PASSWORD:
                raise DocumentError("This PDF is protected with a password. "
                                    "Remove the password and try again.") from e
            raise
        try:
            if len(pdf) > MAX_PDF_PAGES:
                raise DocumentError(f"This PDF has more than {MAX_PDF_PAGES} pages.")
            pages = [_pdf_page_text(pdf, number) for number in range(len(pdf))]
        finally:
            pdf.close()

    empty = pages.count('')
    warning = f"{empty} of {len(pages)} pages have no readable text. They may be scans or pictures." if empty else None
    return '\n\n'.join(page for page in pages if page), warning


def _pdf_page_text(pdf, number):
    page = pdf[number]
    text_page = page.get_textpage()
    try:
        text = text_page.get_text_bounded().replace('\r\n', '\n')
        # PDFium marks the hyphen of a word split over two lines with a control character
        return text.replace('\x02', '-').replace('\ufffe', '-').strip()
    finally:
        text_page.close()
        page.close()


def _read_docx(data):
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        if sum(item.file_size for item in archive.infolist()) > MAX_UNZIPPED_BYTES:
            raise DocumentError("This Word file is too large.")
    return '\n'.join(_docx_lines(Document(io.BytesIO(data)))), None


def _docx_lines(container):
    """Paragraphs and table rows, in the order they appear"""
    for block in container.iter_inner_content():
        if not isinstance(block, Table):
            yield block.text
            continue
        for row in block.rows:
            cells = []
            for cell in {id(cell._tc): cell for cell in row.cells}.values():  # merged cells repeat
                cells.append(' '.join(line for line in _docx_lines(cell) if line.strip()))
            yield ' | '.join(cells)
