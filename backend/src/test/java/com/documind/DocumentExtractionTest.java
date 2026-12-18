package com.documind;

import com.documind.document.DocumentExtractionService;
import com.documind.document.TextChunkingService;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.List;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;
import org.apache.poi.xwpf.usermodel.XWPFDocument;
import org.apache.poi.xwpf.usermodel.XWPFParagraph;
import org.apache.poi.xwpf.usermodel.XWPFRun;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class DocumentExtractionTest {

    private final DocumentExtractionService extractionService = new DocumentExtractionService();
    private final TextChunkingService chunkingService = new TextChunkingService();

    @Test
    void extractsMultiPagePdfAndPreservesPageNumbers() throws Exception {
        byte[] pdfBytes;
        try (PDDocument doc = new PDDocument(); ByteArrayOutputStream baos = new ByteArrayOutputStream()) {
            addPdfPage(doc, "Employee Handbook Overview: Annual leave is 20 business days.");
            addPdfPage(doc, "Payment Terms: Invoices are due within 30 calendar days of receipt.");
            doc.save(baos);
            pdfBytes = baos.toByteArray();
        }

        DocumentExtractionService.ExtractedDocument extracted =
                extractionService.extract(pdfBytes, "application/pdf", "handbook.pdf");

        assertThat(extracted.totalPages()).isEqualTo(2);
        assertThat(extracted.pages()).hasSize(2);
        assertThat(extracted.pages().get(0).pageNumber()).isEqualTo(1);
        assertThat(extracted.pages().get(0).text()).contains("20 business days");
        assertThat(extracted.pages().get(1).pageNumber()).isEqualTo(2);
        assertThat(extracted.pages().get(1).text()).contains("30 calendar days");

        List<TextChunkingService.TextChunk> chunks = chunkingService.chunkDocument(extracted);
        assertThat(chunks).hasSize(2);
        assertThat(chunks.get(0).pageNumber()).isEqualTo(1);
        assertThat(chunks.get(1).pageNumber()).isEqualTo(2);
    }

    @Test
    void extractsDocxParagraphsAndHeadings() throws Exception {
        byte[] docxBytes;
        try (XWPFDocument doc = new XWPFDocument(); ByteArrayOutputStream baos = new ByteArrayOutputStream()) {
            XWPFParagraph heading = doc.createParagraph();
            heading.setStyle("Heading1");
            XWPFRun hRun = heading.createRun();
            hRun.setText("Security Policy");

            XWPFParagraph body = doc.createParagraph();
            XWPFRun bRun = body.createRun();
            bRun.setText("All production secrets must be stored in environment variables.");

            doc.write(baos);
            docxBytes = baos.toByteArray();
        }

        DocumentExtractionService.ExtractedDocument extracted = extractionService.extract(
                docxBytes,
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                "policy.docx"
        );

        assertThat(extracted.totalPages()).isGreaterThanOrEqualTo(1);
        assertThat(extracted.pages().get(0).text()).contains("production secrets");
        assertThat(extracted.pages().get(0).sectionTitle()).isEqualTo("Security Policy");
    }

    @Test
    void extractsTxtContent() {
        byte[] txtBytes = "Quarter 4 Salary Revision Policy\nEligible employees receive reviews in January."
                .getBytes(StandardCharsets.UTF_8);

        DocumentExtractionService.ExtractedDocument extracted =
                extractionService.extract(txtBytes, "text/plain", "salary.txt");

        assertThat(extracted.totalPages()).isEqualTo(1);
        assertThat(extracted.totalWords()).isGreaterThan(5);
        assertThat(extracted.pages().get(0).text()).contains("Salary Revision Policy");
    }

    private void addPdfPage(PDDocument doc, String text) throws Exception {
        PDPage page = new PDPage();
        doc.addPage(page);
        try (PDPageContentStream stream = new PDPageContentStream(doc, page)) {
            stream.beginText();
            stream.setFont(new PDType1Font(Standard14Fonts.FontName.HELVETICA), 12);
            stream.newLineAtOffset(50, 700);
            stream.showText(text);
            stream.endText();
        }
    }
}
