package com.documind.document;

import com.documind.exception.BadRequestException;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.text.PDFTextStripper;
import org.apache.poi.xwpf.usermodel.XWPFDocument;
import org.apache.poi.xwpf.usermodel.XWPFParagraph;
import org.apache.poi.xwpf.usermodel.XWPFTable;
import org.apache.poi.xwpf.usermodel.XWPFTableCell;
import org.apache.poi.xwpf.usermodel.XWPFTableRow;
import org.springframework.stereotype.Service;

@Service
public class DocumentExtractionService {

    private static final int DOCX_WORDS_PER_ESTIMATED_PAGE = 400;
    private static final int TXT_CHARS_PER_LOGICAL_PAGE = 2800;

    public ExtractedDocument extract(byte[] bytes, String contentType, String originalFilename) {
        String lowerName = originalFilename == null ? "" : originalFilename.toLowerCase(Locale.ROOT);
        if ("application/pdf".equalsIgnoreCase(contentType) || lowerName.endsWith(".pdf")) {
            return extractPdf(bytes);
        }
        if ("application/vnd.openxmlformats-officedocument.wordprocessingml.document".equalsIgnoreCase(contentType)
                || lowerName.endsWith(".docx")) {
            return extractDocx(bytes);
        }
        if ("text/plain".equalsIgnoreCase(contentType) || lowerName.endsWith(".txt")) {
            return extractTxt(bytes);
        }
        throw new BadRequestException("Unsupported document format for extraction");
    }

    public ExtractedDocument extractPdf(byte[] bytes) {
        try (PDDocument pdDocument = Loader.loadPDF(bytes)) {
            int totalPages = pdDocument.getNumberOfPages();
            if (totalPages == 0) {
                throw new BadRequestException("PDF contains no pages");
            }
            PDFTextStripper stripper = new PDFTextStripper();
            stripper.setSortByPosition(true);

            List<ExtractedPage> pages = new ArrayList<>();
            int totalWords = 0;

            for (int page = 1; page <= totalPages; page++) {
                stripper.setStartPage(page);
                stripper.setEndPage(page);
                String text = normalizeWhitespace(stripper.getText(pdDocument));
                if (!text.isEmpty()) {
                    totalWords += countWords(text);
                    pages.add(new ExtractedPage(page, detectFirstLineHeading(text), text));
                }
            }

            if (pages.isEmpty()) {
                throw new BadRequestException("No extractable text found in PDF (scanned image-only PDFs are not supported)");
            }

            return new ExtractedDocument(pages, totalPages, totalWords);
        } catch (BadRequestException ex) {
            throw ex;
        } catch (IOException ex) {
            throw new BadRequestException("Failed to parse PDF document: " + ex.getMessage());
        }
    }

    public ExtractedDocument extractDocx(byte[] bytes) {
        try (XWPFDocument doc = new XWPFDocument(new ByteArrayInputStream(bytes))) {
            List<ExtractedPage> pages = new ArrayList<>();
            StringBuilder currentBuffer = new StringBuilder();
            String currentSection = "Document Body";
            int currentPage = 1;
            int currentWordsOnPage = 0;
            int totalWords = 0;

            for (XWPFParagraph paragraph : doc.getParagraphs()) {
                String text = normalizeWhitespace(paragraph.getText());
                if (text.isEmpty()) {
                    continue;
                }
                String style = paragraph.getStyle();
                if (style != null && style.toLowerCase(Locale.ROOT).contains("heading")) {
                    currentSection = truncate(text, 120);
                }

                int words = countWords(text);
                if (currentWordsOnPage > 0 && currentWordsOnPage + words > DOCX_WORDS_PER_ESTIMATED_PAGE) {
                    pages.add(new ExtractedPage(currentPage, currentSection, currentBuffer.toString().trim()));
                    currentPage++;
                    currentBuffer.setLength(0);
                    currentWordsOnPage = 0;
                }

                if (currentBuffer.length() > 0) {
                    currentBuffer.append("\n\n");
                }
                currentBuffer.append(text);
                currentWordsOnPage += words;
                totalWords += words;
            }

            for (XWPFTable table : doc.getTables()) {
                StringBuilder tableText = new StringBuilder();
                for (XWPFTableRow row : table.getRows()) {
                    List<String> cells = new ArrayList<>();
                    for (XWPFTableCell cell : row.getTableCells()) {
                        String cellText = normalizeWhitespace(cell.getText());
                        if (!cellText.isEmpty()) {
                            cells.add(cellText);
                        }
                    }
                    if (!cells.isEmpty()) {
                        tableText.append(String.join(" | ", cells)).append("\n");
                    }
                }
                String normalizedTable = tableText.toString().trim();
                if (!normalizedTable.isEmpty()) {
                    int words = countWords(normalizedTable);
                    if (currentBuffer.length() > 0) {
                        currentBuffer.append("\n\n");
                    }
                    currentBuffer.append(normalizedTable);
                    currentWordsOnPage += words;
                    totalWords += words;
                }
            }

            if (currentBuffer.length() > 0) {
                pages.add(new ExtractedPage(currentPage, currentSection, currentBuffer.toString().trim()));
            }

            if (pages.isEmpty()) {
                throw new BadRequestException("No extractable text found in DOCX document");
            }

            return new ExtractedDocument(pages, pages.size(), totalWords);
        } catch (BadRequestException ex) {
            throw ex;
        } catch (IOException ex) {
            throw new BadRequestException("Failed to parse DOCX document: " + ex.getMessage());
        }
    }

    public ExtractedDocument extractTxt(byte[] bytes) {
        String raw = normalizeWhitespace(new String(bytes, StandardCharsets.UTF_8));
        if (raw.isEmpty()) {
            throw new BadRequestException("Text file contains no readable content");
        }

        List<ExtractedPage> pages = new ArrayList<>();
        int totalWords = countWords(raw);
        int page = 1;
        int start = 0;

        while (start < raw.length()) {
            int end = Math.min(start + TXT_CHARS_PER_LOGICAL_PAGE, raw.length());
            if (end < raw.length()) {
                int lastNewline = raw.lastIndexOf('\n', end);
                if (lastNewline > start + (TXT_CHARS_PER_LOGICAL_PAGE / 2)) {
                    end = lastNewline;
                }
            }
            String slice = raw.substring(start, end).trim();
            if (!slice.isEmpty()) {
                pages.add(new ExtractedPage(page, detectFirstLineHeading(slice), slice));
                page++;
            }
            start = end;
            while (start < raw.length() && Character.isWhitespace(raw.charAt(start))) {
                start++;
            }
        }

        return new ExtractedDocument(pages, pages.size(), totalWords);
    }

    private String normalizeWhitespace(String input) {
        if (input == null) {
            return "";
        }
        return input
                .replace("\r\n", "\n")
                .replace("\r", "\n")
                .replaceAll("[ \\t]+", " ")
                .replaceAll("\\n{3,}", "\n\n")
                .trim();
    }

    private String detectFirstLineHeading(String text) {
        int newline = text.indexOf('\n');
        String firstLine = (newline > 0 ? text.substring(0, newline) : text).trim();
        if (firstLine.length() >= 3 && firstLine.length() <= 100) {
            return firstLine;
        }
        return "Document Section";
    }

    private String truncate(String s, int max) {
        return s.length() <= max ? s : s.substring(0, max);
    }

    private int countWords(String text) {
        if (text == null || text.isBlank()) {
            return 0;
        }
        return text.trim().split("\\s+").length;
    }

    public record ExtractedPage(int pageNumber, String sectionTitle, String text) {
    }

    public record ExtractedDocument(List<ExtractedPage> pages, int totalPages, int totalWords) {
    }
}
