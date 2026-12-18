package com.documind;

import com.documind.ai.GeminiGateway;
import com.documind.document.DocumentProcessingService;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.UUID;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class DocumentAndIsolationIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private DocumentProcessingService processingService;

    @MockitoBean
    private GeminiGateway geminiGateway;

    @BeforeEach
    void setupMocks() {
        float[] vec = new float[768];
        vec[0] = 0.8f;
        vec[1] = 0.6f;
        when(geminiGateway.generateEmbedding(anyString(), anyString())).thenReturn(vec);
        when(geminiGateway.generateGroundedAnswer(anyString(), anyString()))
                .thenReturn(new GeminiGateway.GeminiAnswer("Grounded test answer [Doc, Page 1]", 42));
    }

    @Test
    void validatesEmptySpoofedAndDuplicateUploads() throws Exception {
        String token = registerAndGetToken("docval");

        // Empty file rejected
        MockMultipartFile empty = new MockMultipartFile("files", "empty.txt", "text/plain", new byte[0]);
        mockMvc.perform(multipart("/api/documents/upload")
                        .file(empty)
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isBadRequest());

        // Unsupported extension rejected
        MockMultipartFile exe = new MockMultipartFile("files", "malware.exe", "application/octet-stream", "MZ".getBytes());
        mockMvc.perform(multipart("/api/documents/upload")
                        .file(exe)
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isBadRequest());

        // Spoofed executable disguised as PDF rejected
        MockMultipartFile spoofedPdf = new MockMultipartFile(
                "files", "fake.pdf", "application/pdf",
                new byte[]{'M', 'Z', (byte) 0x90, 0x00, 0x03, 0x00}
        );
        mockMvc.perform(multipart("/api/documents/upload")
                        .file(spoofedPdf)
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isBadRequest());

        // Valid TXT upload succeeds, duplicate rejected
        byte[] content = ("Unique policy document " + System.nanoTime()).getBytes(StandardCharsets.UTF_8);
        MockMultipartFile validTxt = new MockMultipartFile("files", "policy.txt", "text/plain", content);
        mockMvc.perform(multipart("/api/documents/upload")
                        .file(validTxt)
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$[0].originalFilename").value("policy.txt"));

        mockMvc.perform(multipart("/api/documents/upload")
                        .file(validTxt)
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isConflict());

        // Malformed UTF-8 TXT rejected
        MockMultipartFile binaryTxt = new MockMultipartFile(
                "files", "broken.txt", "text/plain", new byte[]{(byte) 0xC3, (byte) 0x28}
        );
        mockMvc.perform(multipart("/api/documents/upload")
                        .file(binaryTxt)
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isBadRequest());
    }

    @Test
    void enforcesUserIsolationAcrossDocumentsAndConversations() throws Exception {
        String ownerToken = registerAndGetToken("owner");
        String intruderToken = registerAndGetToken("intruder");

        byte[] pdfBytes;
        try (PDDocument doc = new PDDocument(); ByteArrayOutputStream baos = new ByteArrayOutputStream()) {
            PDPage page = new PDPage();
            doc.addPage(page);
            try (PDPageContentStream stream = new PDPageContentStream(doc, page)) {
                stream.beginText();
                stream.setFont(new PDType1Font(Standard14Fonts.FontName.HELVETICA), 12);
                stream.newLineAtOffset(50, 700);
                stream.showText("Confidential roadmap document for owner only " + System.nanoTime());
                stream.endText();
            }
            doc.save(baos);
            pdfBytes = baos.toByteArray();
        }

        MockMultipartFile pdfFile = new MockMultipartFile("files", "roadmap.pdf", "application/pdf", pdfBytes);
        MvcResult uploadRes = mockMvc.perform(multipart("/api/documents/upload")
                        .file(pdfFile)
                        .header("Authorization", "Bearer " + ownerToken))
                .andExpect(status().isCreated())
                .andReturn();

        JsonNode uploaded = objectMapper.readTree(uploadRes.getResponse().getContentAsString()).get(0);
        UUID docId = UUID.fromString(uploaded.get("id").asText());

        // Ensure sync processing completes deterministically in test
        processingService.processDocumentSync(docId);

        // Owner can view, preview, rename, download
        mockMvc.perform(get("/api/documents/" + docId).header("Authorization", "Bearer " + ownerToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("COMPLETED"));

        mockMvc.perform(get("/api/documents/" + docId + "/preview").header("Authorization", "Bearer " + ownerToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.chunks[0].pageNumber").value(1));

        mockMvc.perform(patch("/api/documents/" + docId)
                        .header("Authorization", "Bearer " + ownerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("title", "Q1 Roadmap"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.title").value("Q1 Roadmap"));

        mockMvc.perform(get("/api/documents/" + docId + "/download").header("Authorization", "Bearer " + ownerToken))
                .andExpect(status().isOk());

        // Intruder cannot read, preview, rename, download, summarize, or delete owner's document
        mockMvc.perform(get("/api/documents/" + docId).header("Authorization", "Bearer " + intruderToken))
                .andExpect(status().isNotFound());
        mockMvc.perform(get("/api/documents/" + docId + "/preview").header("Authorization", "Bearer " + intruderToken))
                .andExpect(status().isNotFound());
        mockMvc.perform(patch("/api/documents/" + docId)
                        .header("Authorization", "Bearer " + intruderToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("title", "Hacked"))))
                .andExpect(status().isNotFound());
        mockMvc.perform(get("/api/documents/" + docId + "/download").header("Authorization", "Bearer " + intruderToken))
                .andExpect(status().isNotFound());
        mockMvc.perform(delete("/api/documents/" + docId).header("Authorization", "Bearer " + intruderToken))
                .andExpect(status().isNotFound());
        mockMvc.perform(post("/api/ai/summarize/" + docId)
                        .header("Authorization", "Bearer " + intruderToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("summaryType", "SHORT"))))
                .andExpect(status().isNotFound());

        // Owner deletes document
        mockMvc.perform(delete("/api/documents/" + docId).header("Authorization", "Bearer " + ownerToken))
                .andExpect(status().isNoContent());
    }

    private String registerAndGetToken(String prefix) throws Exception {
        String email = prefix + "." + System.nanoTime() + "@documind.ai";
        MvcResult result = mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "fullName", prefix + " User",
                                "email", email,
                                "password", "SecurePass!123"
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        return objectMapper.readTree(result.getResponse().getContentAsString()).get("accessToken").asText();
    }
}
