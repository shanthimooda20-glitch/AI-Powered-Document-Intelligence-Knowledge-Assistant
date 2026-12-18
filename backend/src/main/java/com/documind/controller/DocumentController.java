package com.documind.controller;

import com.documind.document.DocumentService;
import com.documind.dto.document.DocumentPreviewResponse;
import com.documind.dto.document.DocumentResponse;
import com.documind.dto.document.DocumentStatusResponse;
import com.documind.dto.document.PagedResponse;
import com.documind.dto.document.UpdateDocumentRequest;
import com.documind.entity.DocumentStatus;
import com.documind.security.CurrentUserProvider;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.UUID;
import org.springframework.core.io.Resource;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/documents")
@Tag(name = "Documents", description = "Document upload, validation, management, status, and preview")
public class DocumentController {

    private final DocumentService documentService;
    private final CurrentUserProvider currentUserProvider;

    public DocumentController(DocumentService documentService, CurrentUserProvider currentUserProvider) {
        this.documentService = documentService;
        this.currentUserProvider = currentUserProvider;
    }

    @PostMapping(value = "/upload", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @Operation(summary = "Upload one or multiple PDF, DOCX, or TXT documents")
    public ResponseEntity<List<DocumentResponse>> upload(
            @RequestParam("files") List<MultipartFile> files
    ) {
        UUID userId = currentUserProvider.requireCurrentUser().getId();
        return ResponseEntity.status(HttpStatus.CREATED).body(documentService.uploadDocuments(userId, files));
    }

    @GetMapping
    @Operation(summary = "List user documents with pagination, search, and status filter")
    public ResponseEntity<PagedResponse<DocumentResponse>> list(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "12") int size,
            @RequestParam(required = false) String search,
            @RequestParam(required = false) DocumentStatus status
    ) {
        UUID userId = currentUserProvider.requireCurrentUser().getId();
        return ResponseEntity.ok(documentService.listDocuments(userId, page, size, search, status));
    }

    @GetMapping("/{id}")
    @Operation(summary = "Get document metadata")
    public ResponseEntity<DocumentResponse> getDocument(@PathVariable UUID id) {
        UUID userId = currentUserProvider.requireCurrentUser().getId();
        return ResponseEntity.ok(documentService.getDocument(userId, id));
    }

    @GetMapping("/{id}/preview")
    @Operation(summary = "Get extracted text chunks and page structure for preview")
    public ResponseEntity<DocumentPreviewResponse> getPreview(@PathVariable UUID id) {
        UUID userId = currentUserProvider.requireCurrentUser().getId();
        return ResponseEntity.ok(documentService.getPreview(userId, id));
    }

    @PatchMapping("/{id}")
    @Operation(summary = "Rename a document")
    public ResponseEntity<DocumentResponse> rename(
            @PathVariable UUID id,
            @Valid @RequestBody UpdateDocumentRequest request
    ) {
        UUID userId = currentUserProvider.requireCurrentUser().getId();
        return ResponseEntity.ok(documentService.renameDocument(userId, id, request));
    }

    @DeleteMapping("/{id}")
    @Operation(summary = "Delete a document and its associated chunks and embeddings")
    public ResponseEntity<Void> delete(@PathVariable UUID id) {
        UUID userId = currentUserProvider.requireCurrentUser().getId();
        documentService.deleteDocument(userId, id);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/{id}/status")
    @Operation(summary = "Get document processing status")
    public ResponseEntity<DocumentStatusResponse> getStatus(@PathVariable UUID id) {
        UUID userId = currentUserProvider.requireCurrentUser().getId();
        return ResponseEntity.ok(documentService.getStatus(userId, id));
    }

    @PostMapping("/{id}/retry")
    @Operation(summary = "Retry failed or stalled document processing")
    public ResponseEntity<DocumentStatusResponse> retry(@PathVariable UUID id) {
        UUID userId = currentUserProvider.requireCurrentUser().getId();
        return ResponseEntity.ok(documentService.retryProcessing(userId, id));
    }

    @GetMapping("/{id}/download")
    @Operation(summary = "Download the original uploaded document")
    public ResponseEntity<Resource> download(@PathVariable UUID id) {
        UUID userId = currentUserProvider.requireCurrentUser().getId();
        DocumentService.DownloadableFile file = documentService.downloadDocument(userId, id);
        ContentDisposition disposition = ContentDisposition.attachment()
                .filename(file.filename(), StandardCharsets.UTF_8)
                .build();
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(file.contentType()))
                .header(HttpHeaders.CONTENT_DISPOSITION, disposition.toString())
                .body(file.resource());
    }
}
